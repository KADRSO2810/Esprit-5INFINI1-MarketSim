package com.marketsimulator.exception;

/**
 * Exception levée lorsqu'un utilisateur banni tente de se connecter,
 * de réinitialiser son mot de passe ou d'accéder à la plateforme.
 */
public class AccountBannedException extends RuntimeException {

    public AccountBannedException(String message) {
        super(message);
    }
}
