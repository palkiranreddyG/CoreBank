package com.corebank;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

import java.util.TimeZone;

/**
 * Main Spring Boot entry point for CoreBank.
 */
@SpringBootApplication
@EnableScheduling
public class CoreBankApplication {

    @PostConstruct
    public void init() {
        // Enforce UTC system time zone across JVM
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
    }

    public static void main(String[] args) {
        SpringApplication.run(CoreBankApplication.class, args);
    }
}

