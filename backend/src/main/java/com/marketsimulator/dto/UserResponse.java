package com.marketsimulator.dto;

import com.marketsimulator.domain.Role;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserResponse {
    private Long id;
    private String email;
    private String pseudo;
    private Role role;
    private Boolean emailVerified;
    private String authProvider;
}
