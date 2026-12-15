package com.finsight.web;

import com.finsight.common.ApiException;
import com.finsight.domain.User;
import com.finsight.dto.Dtos.ImportRequest;
import com.finsight.repo.UserRepository;
import com.finsight.service.*;
import jakarta.validation.Valid;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.Map;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class DataController {
    private static final Set<String> PERIODS = Set.of("week", "lastweek", "month", "lastmonth", "quarter", "year", "custom");
    private final DataService data;
    private final ReportService reports;
    private final UserRepository users;
    private final PostCreateHooks hooks;

    public DataController(DataService data, ReportService reports, UserRepository users, PostCreateHooks hooks) {
        this.data = data;
        this.reports = reports;
        this.users = users;
        this.hooks = hooks;
    }

    @GetMapping("/export")
    public ResponseEntity<String> export(@AuthenticationPrincipal Integer userId, @RequestParam(required = false) String month) {
        return ResponseEntity.ok().contentType(new MediaType("text", "csv", java.nio.charset.StandardCharsets.UTF_8)).body(data.exportCsv(userId, InsightsController.validMonth(month)));
    }

    @PostMapping("/import")
    public Map<String, Object> importRows(@AuthenticationPrincipal Integer userId, @Valid @RequestBody ImportRequest body) {
        Map<String, Object> out = data.importRows(userId, body.rows().stream().map(r -> new DataService.Row(r.date(), r.description(), r.amount(), r.type())).collect(Collectors.toList()));
        if ((Integer) out.get("imported") > 0) hooks.afterExpense(userId, -1);   // budget alerts only: -1 never matches a transaction
        return out;
    }

    @GetMapping("/reports")
    public ResponseEntity<?> report(@AuthenticationPrincipal Integer userId, @RequestParam(defaultValue = "month") String period,
                                    @RequestParam(required = false) String from, @RequestParam(required = false) String to,
                                    @RequestParam(defaultValue = "json") String format) {
        if (!PERIODS.contains(period) || !(format.equals("json") || format.equals("pdf"))) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid request");
        ReportService.Range range = reports.range(period, from, to);
        if (range == null) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid date range");
        ReportService.Data d = reports.data(userId, range);
        if (format.equals("pdf")) {
            User u = users.findById(userId).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Not found"));
            byte[] pdf = reports.pdf(u, range, d, period.equals("month"));
            return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF)
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"finsight-" + period + "-report.pdf\"").body(pdf);
        }
        return ResponseEntity.ok(reports.json(range, d));
    }
}
