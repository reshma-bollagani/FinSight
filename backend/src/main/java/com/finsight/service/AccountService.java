package com.finsight.service;

import com.finsight.common.ApiException;
import com.finsight.domain.Category;
import com.finsight.domain.User;
import com.finsight.dto.Dtos.PublicUser;
import com.finsight.dto.Dtos.Session;
import com.finsight.repo.CategoryRepository;
import com.finsight.repo.UserRepository;
import com.finsight.security.JwtService;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AccountService {
    public static final Set<String> ESSENTIALS = Set.of("Rent", "Bills", "Health");
    /** name, colour, icon */
    static final List<String[]> DEFAULT_CATEGORIES = List.of(
            new String[]{"Food", "#f97316", "🍔"}, new String[]{"Transport", "#0ea5e9", "🚌"},
            new String[]{"Shopping", "#ec4899", "🛍️"}, new String[]{"Bills", "#eab308", "💡"},
            new String[]{"Rent", "#8b5cf6", "🏠"}, new String[]{"Entertainment", "#14b8a6", "🎬"},
            new String[]{"Health", "#ef4444", "💊"}, new String[]{"Other", "#64748b", "📦"});

    private final UserRepository users;
    private final CategoryRepository categories;
    private final JwtService jwt;
    private final PasswordEncoder encoder;
    private final SecureRandom random = new SecureRandom();

    public AccountService(UserRepository users, CategoryRepository categories, JwtService jwt, PasswordEncoder encoder) {
        this.users = users;
        this.categories = categories;
        this.jwt = jwt;
        this.encoder = encoder;
    }

    public static PublicUser publicUser(User u) { return new PublicUser(u.getId(), u.getName(), u.getEmail(), u.getPhone()); }

    public String randomPasswordHash() {
        byte[] b = new byte[32];
        random.nextBytes(b);
        return encoder.encode(HexFormat.of().formatHex(b));
    }

    @Transactional
    public void seedCategories(Integer userId) {
        for (String[] c : DEFAULT_CATEGORIES) {
            if (categories.existsByUserIdAndName(userId, c[0])) continue;
            Category cat = new Category();
            cat.setUserId(userId);
            cat.setName(c[0]);
            cat.setColor(c[1]);
            cat.setIcon(c[2]);
            cat.setEssential(ESSENTIALS.contains(c[0]));
            categories.save(cat);
        }
    }

    /**
     * Backend gate: a session is never issued for an unverified account. The refresh token is stored only as a
     * SHA-256 hash, so a stolen database cannot be used to log in, and logout really revokes it.
     */
    @Transactional
    public Session issueSession(User user) {
        if (Boolean.FALSE.equals(user.getVerified()))
            throw new ApiException(HttpStatus.FORBIDDEN, "Please verify your email or mobile number to continue", Map.of("needsVerify", true));
        String access = jwt.accessToken(user.getId());
        String refresh = jwt.refreshToken(user.getId());
        user.setRefreshHash(Hashing.sha256Hex(refresh));
        users.save(user);
        return new Session(access, refresh, publicUser(user));
    }

    public static String tokenHash(String token) { return Hashing.sha256Hex(token); }
}
