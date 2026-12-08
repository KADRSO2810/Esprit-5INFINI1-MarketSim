package com.marketsimulator.config;

import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.flyway.FlywayConfigurationCustomizer;
import org.springframework.boot.autoconfigure.flyway.FlywayMigrationStrategy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

import javax.sql.DataSource;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.Statement;
import java.util.regex.Pattern;

/**
 * Compatibilité Flyway avec TiDB Cloud Serverless sous le profil {@code prod}.
 * <p>
 * TiDB est compatible MySQL 8.0 / MariaDB pour l'ensemble des migrations V1..V29,
 * à l'exception de la clause MariaDB {@code DROP FOREIGN KEY IF EXISTS} (utilisée dans V6).
 * Ce adaptateur réécrit uniquement les instructions DDL concernées sur la connexion Flyway
 * sans modifier les fichiers SQL de {@code db/migration} (préservant 100 % des checksums
 * MariaDB en développement local).
 */
@Slf4j
@Configuration
@Profile("prod")
public class TiDbFlywayCompatibilityConfig {

    private static final Pattern DROP_FK_IF_EXISTS =
            Pattern.compile("(?i)\\bDROP\\s+FOREIGN\\s+KEY\\s+IF\\s+EXISTS\\b");

    private static final Pattern ALTER_DROP_INDEX_IF_EXISTS =
            Pattern.compile("(?i)\\bALTER\\s+TABLE\\s+([`\"\\w]+)\\s+DROP\\s+INDEX\\s+IF\\s+EXISTS\\s+([`\"\\w]+)");

    @Bean
    public FlywayConfigurationCustomizer tidbFlywayDataSourceCustomizer() {
        return configuration -> {
            DataSource original = configuration.getDataSource();
            if (original != null) {
                configuration.dataSource(wrapDataSource(original));
            }
        };
    }

    @Bean
    public FlywayMigrationStrategy tidbFlywayMigrationStrategy() {
        return flyway -> {
            flyway.repair();
            flyway.migrate();
        };
    }

    static String rewriteSqlForTiDb(String sql) {
        if (sql == null || sql.isBlank()) {
            return sql;
        }
        String rewritten = DROP_FK_IF_EXISTS.matcher(sql).replaceAll("DROP FOREIGN KEY");
        rewritten = ALTER_DROP_INDEX_IF_EXISTS.matcher(rewritten).replaceAll("DROP INDEX IF EXISTS $2 ON $1");
        if (!rewritten.equals(sql)) {
            log.info("[TIDB FLYWAY COMPAT] Rewritten DDL for TiDB: {}", rewritten.trim());
        }
        return rewritten;
    }

    static DataSource wrapDataSource(DataSource delegate) {
        return (DataSource) Proxy.newProxyInstance(
                DataSource.class.getClassLoader(),
                new Class<?>[]{DataSource.class},
                (proxy, method, args) -> {
                    Object result = invokeUnwrapped(delegate, method, args);
                    if (result instanceof Connection conn && "getConnection".equals(method.getName())) {
                        return wrapConnection(conn);
                    }
                    return result;
                }
        );
    }

    private static Connection wrapConnection(Connection delegate) {
        return (Connection) Proxy.newProxyInstance(
                Connection.class.getClassLoader(),
                new Class<?>[]{Connection.class},
                (proxy, method, args) -> {
                    Object result = invokeUnwrapped(delegate, method, args);
                    if (result instanceof Statement stmt && "createStatement".equals(method.getName())) {
                        return wrapStatement(stmt);
                    }
                    return result;
                }
        );
    }

    private static Statement wrapStatement(Statement delegate) {
        return (Statement) Proxy.newProxyInstance(
                Statement.class.getClassLoader(),
                new Class<?>[]{Statement.class},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if (args != null && args.length > 0 && args[0] instanceof String sql
                            && ("execute".equals(name) || "executeUpdate".equals(name) || "addBatch".equals(name))) {
                        Object[] updatedArgs = args.clone();
                        updatedArgs[0] = rewriteSqlForTiDb(sql);
                        return invokeUnwrapped(delegate, method, updatedArgs);
                    }
                    return invokeUnwrapped(delegate, method, args);
                }
        );
    }

    private static Object invokeUnwrapped(Object target, java.lang.reflect.Method method, Object[] args) throws Throwable {
        try {
            return method.invoke(target, args);
        } catch (InvocationTargetException ex) {
            throw ex.getTargetException();
        }
    }
}
