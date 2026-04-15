//! User Lease Database Module
//! Manages exclusive user-to-account leases with FIFO allocation and switch limits.

use chrono::{DateTime, FixedOffset, TimeZone, Utc};
use rusqlite::{params, Connection, OptionalExtension, Transaction, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

pub const USER_SWITCH_COOLDOWN_SECS: i64 = 30 * 60;
pub const USER_DAILY_SWITCH_LIMIT: i64 = 5;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserLease {
    pub token_id: String,
    pub account_id: String,
    pub assigned_at: i64,
    pub last_used_at: i64,
    pub last_switch_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserSwitchStatus {
    pub can_switch: bool,
    pub remaining_switches_today: i64,
    pub daily_limit: i64,
    pub next_switch_at: Option<i64>,
    pub next_reset_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SwitchAccountResult {
    pub previous_account_id: Option<String>,
    pub account_id: String,
    pub switched_at: i64,
    pub next_switch_at: i64,
    pub remaining_switches_today: i64,
    pub daily_limit: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum LeaseError {
    TokenInactive,
    CooldownActive {
        next_switch_at: i64,
        remaining_switches_today: i64,
        daily_limit: i64,
    },
    DailyLimitReached {
        next_reset_at: i64,
        daily_limit: i64,
    },
    NoAvailableAccount,
    NoAlternativeAccount,
    Storage(String),
}

impl std::fmt::Display for LeaseError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            LeaseError::TokenInactive => write!(f, "Token is inactive or expired"),
            LeaseError::CooldownActive { next_switch_at, .. } => {
                write!(f, "Switch cooldown active until {}", next_switch_at)
            }
            LeaseError::DailyLimitReached { next_reset_at, .. } => {
                write!(f, "Daily switch limit reached until {}", next_reset_at)
            }
            LeaseError::NoAvailableAccount => write!(f, "No available account in pool"),
            LeaseError::NoAlternativeAccount => write!(f, "No alternative account available"),
            LeaseError::Storage(msg) => write!(f, "{}", msg),
        }
    }
}

impl From<rusqlite::Error> for LeaseError {
    fn from(value: rusqlite::Error) -> Self {
        LeaseError::Storage(value.to_string())
    }
}

fn beijing_day_window(now: i64) -> Result<(i64, i64), LeaseError> {
    let offset = FixedOffset::east_opt(8 * 3600)
        .ok_or_else(|| LeaseError::Storage("Failed to construct UTC+8 timezone".to_string()))?;
    let now_dt: DateTime<Utc> = DateTime::from_timestamp(now, 0)
        .ok_or_else(|| LeaseError::Storage("Invalid timestamp".to_string()))?;
    let local_now = now_dt.with_timezone(&offset);
    let day_start_local = local_now
        .date_naive()
        .and_hms_opt(0, 0, 0)
        .ok_or_else(|| LeaseError::Storage("Failed to build day start".to_string()))?;
    let day_start = offset
        .from_local_datetime(&day_start_local)
        .single()
        .ok_or_else(|| LeaseError::Storage("Failed to resolve day start timezone".to_string()))?
        .timestamp();
    Ok((day_start, day_start + 24 * 3600))
}

fn is_token_active(token: &crate::modules::user_token_db::UserToken, now: i64) -> bool {
    if !token.enabled {
        return false;
    }
    token.expires_at.map(|ts| ts > now).unwrap_or(true)
}

pub fn get_db_path() -> Result<PathBuf, String> {
    let mut path = crate::modules::account::get_data_dir()?;
    path.push("user_leases.db");
    Ok(path)
}

fn connect_db() -> Result<Connection, LeaseError> {
    let path = get_db_path().map_err(LeaseError::Storage)?;
    let conn = Connection::open(path)?;
    conn.pragma_update(None, "journal_mode", "WAL")
        .map_err(|e| LeaseError::Storage(e.to_string()))?;
    conn.pragma_update(None, "busy_timeout", 5000)
        .map_err(|e| LeaseError::Storage(e.to_string()))?;
    Ok(conn)
}

pub fn init_db() -> Result<(), String> {
    let conn = connect_db().map_err(|e| e.to_string())?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS user_account_leases (
            token_id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL UNIQUE,
            assigned_at INTEGER NOT NULL,
            last_used_at INTEGER NOT NULL,
            last_switch_at INTEGER,
            updated_at INTEGER NOT NULL
        )",
        [],
    )
    .map_err(|e| e.to_string())?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS account_fifo_state (
            account_id TEXT PRIMARY KEY,
            last_assigned_at INTEGER NOT NULL DEFAULT 0,
            assign_count INTEGER NOT NULL DEFAULT 0
        )",
        [],
    )
    .map_err(|e| e.to_string())?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS user_switch_logs (
            id TEXT PRIMARY KEY,
            token_id TEXT NOT NULL,
            from_account_id TEXT,
            to_account_id TEXT,
            switched_at INTEGER NOT NULL,
            success INTEGER NOT NULL DEFAULT 1,
            reason TEXT
        )",
        [],
    )
    .map_err(|e| e.to_string())?;

    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_user_switch_logs_token_time
         ON user_switch_logs(token_id, switched_at DESC)",
        [],
    )
    .map_err(|e| e.to_string())?;

    Ok(())
}

fn cleanup_inactive_leases(tx: &Transaction<'_>, now: i64) -> Result<(), LeaseError> {
    let mut stmt = tx.prepare("SELECT token_id FROM user_account_leases")?;
    let token_ids = stmt
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;

    for token_id in token_ids {
        let is_active = match crate::modules::user_token_db::get_token_by_id(&token_id) {
            Ok(Some(token)) => is_token_active(&token, now),
            _ => false,
        };
        if !is_active {
            tx.execute(
                "DELETE FROM user_account_leases WHERE token_id = ?1",
                params![token_id],
            )?;
        }
    }
    Ok(())
}

fn ensure_token_active(token_id: &str, now: i64) -> Result<(), LeaseError> {
    let token = crate::modules::user_token_db::get_token_by_id(token_id)
        .map_err(LeaseError::Storage)?
        .ok_or(LeaseError::TokenInactive)?;

    if is_token_active(&token, now) {
        Ok(())
    } else {
        Err(LeaseError::TokenInactive)
    }
}

fn query_fifo_state(tx: &Transaction<'_>) -> Result<HashMap<String, i64>, LeaseError> {
    let mut stmt = tx.prepare("SELECT account_id, last_assigned_at FROM account_fifo_state")?;
    let rows = stmt
        .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows.into_iter().collect())
}

fn is_account_assignable(account: &crate::models::Account) -> bool {
    !account.disabled && !account.proxy_disabled && !account.validation_blocked
}

fn select_fifo_account(
    tx: &Transaction<'_>,
    candidates: Vec<crate::models::Account>,
) -> Result<Option<crate::models::Account>, LeaseError> {
    if candidates.is_empty() {
        return Ok(None);
    }

    let fifo_state = query_fifo_state(tx)?;
    let mut sorted = candidates;
    sorted.sort_by(|a, b| {
        let a_last = fifo_state.get(&a.id).copied().unwrap_or(0);
        let b_last = fifo_state.get(&b.id).copied().unwrap_or(0);
        a_last.cmp(&b_last).then_with(|| a.id.cmp(&b.id))
    });
    Ok(sorted.into_iter().next())
}

fn upsert_fifo_state(tx: &Transaction<'_>, account_id: &str, now: i64) -> Result<(), LeaseError> {
    tx.execute(
        "INSERT INTO account_fifo_state (account_id, last_assigned_at, assign_count)
         VALUES (?1, ?2, 1)
         ON CONFLICT(account_id) DO UPDATE SET
           last_assigned_at = excluded.last_assigned_at,
           assign_count = account_fifo_state.assign_count + 1",
        params![account_id, now],
    )?;
    Ok(())
}

fn daily_switch_count(
    tx: &Transaction<'_>,
    token_id: &str,
    day_start: i64,
    day_end: i64,
) -> Result<i64, LeaseError> {
    let count: i64 = tx.query_row(
        "SELECT COUNT(*) FROM user_switch_logs
         WHERE token_id = ?1 AND success = 1 AND switched_at >= ?2 AND switched_at < ?3",
        params![token_id, day_start, day_end],
        |row| row.get(0),
    )?;
    Ok(count)
}

fn current_lease(tx: &Transaction<'_>, token_id: &str) -> Result<Option<UserLease>, LeaseError> {
    tx.query_row(
        "SELECT token_id, account_id, assigned_at, last_used_at, last_switch_at
         FROM user_account_leases WHERE token_id = ?1",
        params![token_id],
        |row| {
            Ok(UserLease {
                token_id: row.get(0)?,
                account_id: row.get(1)?,
                assigned_at: row.get(2)?,
                last_used_at: row.get(3)?,
                last_switch_at: row.get(4)?,
            })
        },
    )
    .optional()
    .map_err(LeaseError::from)
}

fn occupied_accounts(tx: &Transaction<'_>, exclude_token_id: &str) -> Result<HashSet<String>, LeaseError> {
    let mut stmt = tx.prepare(
        "SELECT account_id FROM user_account_leases WHERE token_id != ?1",
    )?;
    let ids = stmt
        .query_map(params![exclude_token_id], |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(ids.into_iter().collect())
}

pub fn get_switch_status(
    token_id: &str,
    cooldown_secs: i64,
    daily_limit: i64,
) -> Result<UserSwitchStatus, LeaseError> {
    let now = Utc::now().timestamp();
    ensure_token_active(token_id, now)?;

    let mut conn = connect_db()?;
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    cleanup_inactive_leases(&tx, now)?;

    let (day_start, day_end) = beijing_day_window(now)?;
    let today_count = daily_switch_count(&tx, token_id, day_start, day_end)?;
    let remaining = (daily_limit - today_count).max(0);

    let lease = current_lease(&tx, token_id)?;
    let mut next_switch_at = None;
    let can_switch = if remaining <= 0 {
        false
    } else if let Some(last_switch_at) = lease.and_then(|l| l.last_switch_at) {
        let candidate = last_switch_at + cooldown_secs;
        if candidate > now {
            next_switch_at = Some(candidate);
            false
        } else {
            true
        }
    } else {
        true
    };

    tx.commit()?;

    Ok(UserSwitchStatus {
        can_switch,
        remaining_switches_today: remaining,
        daily_limit,
        next_switch_at,
        next_reset_at: day_end,
    })
}

pub fn get_or_assign_account_for_token(token_id: &str) -> Result<String, LeaseError> {
    let now = Utc::now().timestamp();
    ensure_token_active(token_id, now)?;

    let mut conn = connect_db()?;
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    cleanup_inactive_leases(&tx, now)?;

    let accounts = crate::modules::account::list_accounts()
        .map_err(LeaseError::Storage)?;
    let account_map: HashMap<String, crate::models::Account> =
        accounts.into_iter().map(|a| (a.id.clone(), a)).collect();

    if let Some(existing) = current_lease(&tx, token_id)? {
        if let Some(account) = account_map.get(&existing.account_id) {
            if is_account_assignable(account) {
                tx.execute(
                    "UPDATE user_account_leases
                     SET last_used_at = ?1, updated_at = ?1
                     WHERE token_id = ?2",
                    params![now, token_id],
                )?;
                tx.commit()?;
                return Ok(existing.account_id);
            }
        }
        tx.execute(
            "DELETE FROM user_account_leases WHERE token_id = ?1",
            params![token_id],
        )?;
    }

    let occupied = occupied_accounts(&tx, token_id)?;
    let candidates: Vec<crate::models::Account> = account_map
        .into_values()
        .filter(is_account_assignable)
        .filter(|a| !occupied.contains(&a.id))
        .collect();

    let selected = select_fifo_account(&tx, candidates)?.ok_or(LeaseError::NoAvailableAccount)?;

    tx.execute(
        "INSERT INTO user_account_leases
         (token_id, account_id, assigned_at, last_used_at, last_switch_at, updated_at)
         VALUES (?1, ?2, ?3, ?3, NULL, ?3)",
        params![token_id, selected.id, now],
    )?;
    upsert_fifo_state(&tx, &selected.id, now)?;
    tx.commit()?;

    Ok(selected.id)
}

pub fn switch_account_for_token(
    token_id: &str,
    cooldown_secs: i64,
    daily_limit: i64,
) -> Result<SwitchAccountResult, LeaseError> {
    let now = Utc::now().timestamp();
    ensure_token_active(token_id, now)?;

    let mut conn = connect_db()?;
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    cleanup_inactive_leases(&tx, now)?;

    let (day_start, day_end) = beijing_day_window(now)?;
    let today_count = daily_switch_count(&tx, token_id, day_start, day_end)?;
    if today_count >= daily_limit {
        return Err(LeaseError::DailyLimitReached {
            next_reset_at: day_end,
            daily_limit,
        });
    }

    let current = current_lease(&tx, token_id)?;
    if let Some(last_switch_at) = current.as_ref().and_then(|l| l.last_switch_at) {
        let next_switch_at = last_switch_at + cooldown_secs;
        if next_switch_at > now {
            return Err(LeaseError::CooldownActive {
                next_switch_at,
                remaining_switches_today: (daily_limit - today_count).max(0),
                daily_limit,
            });
        }
    }

    let accounts = crate::modules::account::list_accounts()
        .map_err(LeaseError::Storage)?;
    let occupied = occupied_accounts(&tx, token_id)?;
    let current_account = current.as_ref().map(|l| l.account_id.clone());

    let candidates: Vec<crate::models::Account> = accounts
        .into_iter()
        .filter(is_account_assignable)
        .filter(|a| !occupied.contains(&a.id))
        .filter(|a| current_account.as_deref() != Some(a.id.as_str()))
        .collect();

    let selected = select_fifo_account(&tx, candidates)?.ok_or_else(|| {
        if current_account.is_some() {
            LeaseError::NoAlternativeAccount
        } else {
            LeaseError::NoAvailableAccount
        }
    })?;

    match &current_account {
        Some(_) => {
            tx.execute(
                "UPDATE user_account_leases
                 SET account_id = ?1, assigned_at = ?2, last_used_at = ?2, last_switch_at = ?2, updated_at = ?2
                 WHERE token_id = ?3",
                params![selected.id, now, token_id],
            )?;
        }
        None => {
            tx.execute(
                "INSERT INTO user_account_leases
                 (token_id, account_id, assigned_at, last_used_at, last_switch_at, updated_at)
                 VALUES (?1, ?2, ?3, ?3, ?3, ?3)",
                params![token_id, selected.id, now],
            )?;
        }
    }

    upsert_fifo_state(&tx, &selected.id, now)?;

    tx.execute(
        "INSERT INTO user_switch_logs
         (id, token_id, from_account_id, to_account_id, switched_at, success, reason)
         VALUES (?1, ?2, ?3, ?4, ?5, 1, 'manual_switch')",
        params![
            uuid::Uuid::new_v4().to_string(),
            token_id,
            current_account,
            selected.id,
            now
        ],
    )?;

    tx.commit()?;

    let used_today_after = today_count + 1;
    let remaining_after = (daily_limit - used_today_after).max(0);

    Ok(SwitchAccountResult {
        previous_account_id: current.and_then(|l| Some(l.account_id)),
        account_id: selected.id,
        switched_at: now,
        next_switch_at: now + cooldown_secs,
        remaining_switches_today: remaining_after,
        daily_limit,
    })
}
