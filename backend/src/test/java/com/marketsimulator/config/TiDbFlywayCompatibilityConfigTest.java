package com.marketsimulator.config;

import org.junit.jupiter.api.Test;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.Statement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class TiDbFlywayCompatibilityConfigTest {

    @Test
    void rewritesDropForeignKeyIfExistsForTiDb() {
        String input = "ALTER TABLE portfolios DROP FOREIGN KEY IF EXISTS fk_portfolio_user";
        String expected = "ALTER TABLE portfolios DROP FOREIGN KEY fk_portfolio_user";
        assertEquals(expected, TiDbFlywayCompatibilityConfig.rewriteSqlForTiDb(input));
    }

    @Test
    void rewritesAlterTableDropIndexIfExistsForTiDb() {
        String input = "ALTER TABLE portfolios DROP INDEX IF EXISTS user_id";
        String expected = "DROP INDEX IF EXISTS user_id ON portfolios";
        assertEquals(expected, TiDbFlywayCompatibilityConfig.rewriteSqlForTiDb(input));
    }

    @Test
    void leavesStandardSqlUntouched() {
        String input = "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users (google_sub)";
        assertEquals(input, TiDbFlywayCompatibilityConfig.rewriteSqlForTiDb(input));
    }

    @Test
    void wrappedDataSourceRewritesStatementExecuteSql() throws Exception {
        DataSource delegateDs = mock(DataSource.class);
        Connection delegateConn = mock(Connection.class);
        Statement delegateStmt = mock(Statement.class);

        when(delegateDs.getConnection()).thenReturn(delegateConn);
        when(delegateConn.createStatement()).thenReturn(delegateStmt);

        DataSource wrapped = TiDbFlywayCompatibilityConfig.wrapDataSource(delegateDs);
        try (Connection conn = wrapped.getConnection(); Statement stmt = conn.createStatement()) {
            stmt.execute("ALTER TABLE portfolios DROP FOREIGN KEY IF EXISTS fk_portfolio_user");
        }

        verify(delegateStmt).execute("ALTER TABLE portfolios DROP FOREIGN KEY fk_portfolio_user");
    }
}
