package com.finsight.service;

import com.finsight.common.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

@Service
public class MailService {
    private static final Logger log = LoggerFactory.getLogger(MailService.class);
    private final JavaMailSender sender;
    private final String user;

    public MailService(JavaMailSender sender, @Value("${spring.mail.username:}") String user) {
        this.sender = sender;
        this.user = user;
    }

    public boolean configured() { return user != null && !user.isBlank(); }

    /** Message bodies are never logged: they can contain codes and reset links. */
    public void send(String to, String subject, String text) {
        if (!configured()) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Email sending is not configured on this server");
        SimpleMailMessage m = new SimpleMailMessage();
        m.setFrom("FinSight <" + user + ">");
        m.setTo(to);
        m.setSubject(subject);
        m.setText(text);
        sender.send(m);
        log.info("mail.sent subject={}", subject);
    }
}
