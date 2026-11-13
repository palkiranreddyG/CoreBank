package com.corebank.common.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * OpenAPI configuration for CoreBank REST API documentation.
 */
@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI coreBankOpenAPI() {
        return new OpenAPI()
            .info(new Info()
                .title("CoreBank Modular Monolith API")
                .description("Production-grade core banking service API documentation")
                .version("0.0.1-SNAPSHOT")
                .contact(new Contact().name("CoreBank Engineering").email("engineering@corebank.local"))
                .license(new License().name("MIT").url("https://opensource.org/licenses/MIT")));
    }
}

