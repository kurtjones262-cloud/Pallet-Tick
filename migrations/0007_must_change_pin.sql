-- PalletTrack Centralised Database Schema Migration 0007: First-Login Default Passcode Enforcement
-- Adds must_change_pin flag to users so accounts provisioned with default passcode 0000 prompt users to set a personal passcode.

ALTER TABLE users ADD COLUMN must_change_pin INTEGER NOT NULL DEFAULT 0;
