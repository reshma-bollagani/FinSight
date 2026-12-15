package com.finsight.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;

/** Request and response shapes. Field names match what the React client already sends and expects. */
public final class Dtos {
    private Dtos() {}

    public record PublicUser(Integer id, String name, String email, String phone) {}

    public record Session(String accessToken, String refreshToken, PublicUser user) {}

    public record Tokens(String accessToken, String refreshToken) {}

    public record LoginRequest(@NotBlank @Email @Size(max = 120) String email, @NotBlank @Size(max = 100) String password) {}

    public record RefreshRequest(@NotBlank @Size(min = 10, max = 2000) String refreshToken) {}

    public record ForgotRequest(@NotBlank @Email @Size(max = 120) String email) {}

    public record ResetRequest(@NotBlank @Size(min = 64, max = 64) String token, @NotBlank @Size(min = 8, max = 100) String password) {}

    public record OtpSendRequest(@NotBlank String channel, @NotBlank @Size(min = 3, max = 120) String target, String mode) {}

    public record OtpVerifyRequest(@NotBlank String channel, @NotBlank @Size(min = 3, max = 120) String target,
                                   @NotBlank @Pattern(regexp = "\\d{4,8}", message = "Enter the numeric code") String code,
                                   String mode, String name) {}

    public record PhoneSendRequest(@NotBlank @Size(min = 10, max = 20) String phone) {}

    public record PhoneVerifyRequest(@NotBlank @Size(max = 20) String phone,
                                     @NotBlank @Pattern(regexp = "\\d{4,8}", message = "Enter the numeric code") String code, String name) {}

    public record GoogleRequest(@NotBlank @Size(min = 20, max = 4000) String credential) {}

    public record NameRequest(String name) {}

    public record TransactionRequest(@NotNull @Pattern(regexp = "income|expense", message = "must be income or expense") String type,
                                     @NotNull @DecimalMin(value = "0.01", message = "must be greater than 0") @DecimalMax("1000000000") BigDecimal amount,
                                     @NotBlank @Size(max = 120) String description,
                                     @NotBlank String date, Integer categoryId, Boolean shared) {}

    public record CategoryRequest(@NotBlank @Size(max = 30) String name, @NotBlank @Pattern(regexp = "^#[0-9a-fA-F]{6}$", message = "must be a hex colour") String color,
                                  @NotBlank @Size(max = 8) String icon) {}

    public record EssentialRequest(@NotNull Boolean essential) {}

    public record BudgetRequest(@NotNull Integer categoryId, @NotNull @DecimalMin("0.01") @DecimalMax("1000000000") BigDecimal amount) {}

    public record GoalRequest(@NotBlank @Size(max = 60) String name, @NotNull @DecimalMin("0.01") @DecimalMax("1000000000") BigDecimal target,
                              BigDecimal saved, @NotBlank String deadline) {}

    public record AmountRequest(@NotNull @DecimalMin("0.01") @DecimalMax("1000000000") BigDecimal amount) {}

    public record AffordabilityRequest(@NotNull @DecimalMin("0.01") @DecimalMax("1000000000") BigDecimal amount,
                                       @DecimalMin("0.01") @DecimalMax("1000000000") BigDecimal balance,
                                       @DecimalMin("0.01") @DecimalMax("1000000000") BigDecimal buffer) {}

    public record RecurringRequest(@NotNull @Pattern(regexp = "income|expense") String type,
                                   @NotNull @DecimalMin("0.01") @DecimalMax("1000000000") BigDecimal amount,
                                   @NotBlank @Size(max = 120) String description, @NotNull Integer categoryId,
                                   @NotNull @Pattern(regexp = "weekly|monthly") String frequency, @NotBlank String nextRun) {}

    public record AnomalyStatusRequest(@NotNull @Pattern(regexp = "new|reviewed|confirmed|dismissed") String status) {}

    public record ChatRequest(@NotBlank @Size(max = 500) String message) {}

    public record ParseRequest(@NotBlank @Size(max = 200) String text) {}

    public record ReceiptRequest(@NotBlank @Size(min = 100, max = 8_000_000) String image,
                                 @NotNull @Pattern(regexp = "image/jpeg|image/png|image/webp") String mimeType) {}

    public record ImportRow(@NotBlank @Size(max = 40) String date, @NotBlank @Size(max = 200) String description,
                            @NotNull @DecimalMin("0.01") @DecimalMax("1000000000") BigDecimal amount,
                            @NotNull @Pattern(regexp = "income|expense") String type) {}

    public record ImportRequest(@NotNull @Size(min = 1, max = 2000) java.util.List<@jakarta.validation.Valid ImportRow> rows) {}

    public record HouseholdNameRequest(@NotBlank @Size(min = 2, max = 40) String name) {}

    public record JoinRequest(@NotBlank @Size(min = 4, max = 12) String code) {}

    public record HouseholdBudgetRequest(@NotBlank @Size(max = 30) String category,
                                         @NotNull @DecimalMin("0.01") @DecimalMax("1000000000") BigDecimal amount) {}

    public record PushKeys(@NotBlank @Size(max = 200) String p256dh, @NotBlank @Size(max = 100) String auth) {}

    public record PushSubscribeRequest(@NotBlank @Size(max = 2000) String endpoint, @NotNull @jakarta.validation.Valid PushKeys keys) {}

    public record PushUnsubscribeRequest(@NotBlank @Size(max = 2000) String endpoint) {}
}
