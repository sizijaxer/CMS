USE [CMS]
GO
/*
  Claude Code token usage (spec: GitHub issue #19). Safe to run again: tables, columns and indexes are created only if
  missing, the view is recreated, and the starting prices are added only while ModelPrice is empty, so later price edits
  are kept. It also upgrades tables made before 1-hour cache writes had their own count and price.
  Run it before starting the version that reads these tables.
*/
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO
-- One row per assistant message. A resumed or forked session copies earlier messages into a new transcript under a new
-- session id; the message id is the only key that survives the copy, so each message is stored once.
-- UsageTime is UTC; UsageDate is its date in Taipei (UTC+8). CostUsd is NULL when no price applied.
-- CacheCreationTokens counts all cache writes; CacheCreation1hTokens is the part of them kept for 1 hour, not 5 minutes.
IF OBJECT_ID(N'dbo.TokenUsageMessage') IS NULL
CREATE TABLE [dbo].[TokenUsageMessage](
	[MessageId] [nvarchar](100) NOT NULL,
	[SessionId] [uniqueidentifier] NOT NULL,
	[UserId] [nvarchar](200) NOT NULL,
	[Project] [nvarchar](200) NOT NULL,
	[Model] [nvarchar](100) NOT NULL,
	[UsageTime] [datetime2](3) NOT NULL,
	[UsageDate] [date] NOT NULL,
	[InputTokens] [bigint] NOT NULL,
	[CacheCreationTokens] [bigint] NOT NULL,
	[CacheReadTokens] [bigint] NOT NULL,
	[OutputTokens] [bigint] NOT NULL,
	[CostUsd] [decimal](18, 6) NULL,
	[CacheCreation1hTokens] [bigint] NOT NULL,
 CONSTRAINT [PK_TokenUsageMessage] PRIMARY KEY CLUSTERED ([MessageId] ASC),
 CONSTRAINT [FK_TokenUsageMessage_AppUser] FOREIGN KEY ([UserId]) REFERENCES [dbo].[AppUser] ([UserId])
)
GO
-- Upgrade, in a batch for each step because a batch cannot use a column it adds. How the cache writes of older rows
-- were split is not known: they count as 5-minute writes, as they were priced, and keep their cost.
IF COL_LENGTH(N'dbo.TokenUsageMessage', N'CacheCreation1hTokens') IS NULL
ALTER TABLE [dbo].[TokenUsageMessage] ADD [CacheCreation1hTokens] [bigint] NULL
GO
UPDATE [dbo].[TokenUsageMessage] SET [CacheCreation1hTokens] = 0 WHERE [CacheCreation1hTokens] IS NULL
GO
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.TokenUsageMessage'), N'CacheCreation1hTokens', 'AllowsNull') = 1
ALTER TABLE [dbo].[TokenUsageMessage] ALTER COLUMN [CacheCreation1hTokens] [bigint] NOT NULL
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_TokenUsageMessage_UserId_UsageDate')
CREATE INDEX [IX_TokenUsageMessage_UserId_UsageDate] ON [dbo].[TokenUsageMessage] ([UserId], [UsageDate])
GO
-- USD per million tokens. A message is priced with the row of its model whose EffectiveDate is the latest on or
-- before its UsageDate. CacheWritePerMTok is for cache writes kept 5 minutes (1.25x input), CacheWrite1hPerMTok for
-- those kept 1 hour (2x input). Maintained with SQL; there is no UI.
IF OBJECT_ID(N'dbo.ModelPrice') IS NULL
CREATE TABLE [dbo].[ModelPrice](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[Model] [nvarchar](100) NOT NULL,
	[EffectiveDate] [date] NOT NULL,
	[InputPerMTok] [decimal](18, 6) NOT NULL,
	[CacheWritePerMTok] [decimal](18, 6) NOT NULL,
	[CacheReadPerMTok] [decimal](18, 6) NOT NULL,
	[OutputPerMTok] [decimal](18, 6) NOT NULL,
	[CacheWrite1hPerMTok] [decimal](18, 6) NOT NULL,
 CONSTRAINT [PK_ModelPrice] PRIMARY KEY CLUSTERED ([pkid] ASC),
 CONSTRAINT [UQ_ModelPrice_Model_EffectiveDate] UNIQUE ([Model], [EffectiveDate])
)
GO
-- Upgrade: older price rows, edited or added ones too, get 2x their input price.
IF COL_LENGTH(N'dbo.ModelPrice', N'CacheWrite1hPerMTok') IS NULL
ALTER TABLE [dbo].[ModelPrice] ADD [CacheWrite1hPerMTok] [decimal](18, 6) NULL
GO
UPDATE [dbo].[ModelPrice] SET [CacheWrite1hPerMTok] = 2 * [InputPerMTok] WHERE [CacheWrite1hPerMTok] IS NULL
GO
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.ModelPrice'), N'CacheWrite1hPerMTok', 'AllowsNull') = 1
ALTER TABLE [dbo].[ModelPrice] ALTER COLUMN [CacheWrite1hPerMTok] [decimal](18, 6) NOT NULL
GO
-- A user's personal key for reporting usage from a Claude Code hook. Only the SHA-256 of the key is stored (hex).
IF OBJECT_ID(N'dbo.AppUserReportKey') IS NULL
CREATE TABLE [dbo].[AppUserReportKey](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[UserId] [nvarchar](200) NOT NULL,
	[KeyHash] [varchar](64) NOT NULL,
	[CreatedTime] [datetime] NOT NULL,
	[LastUsedTime] [datetime] NULL,
 CONSTRAINT [PK_AppUserReportKey] PRIMARY KEY CLUSTERED ([pkid] ASC),
 CONSTRAINT [UQ_AppUserReportKey_UserId] UNIQUE ([UserId]),
 CONSTRAINT [UQ_AppUserReportKey_KeyHash] UNIQUE ([KeyHash]),
 CONSTRAINT [FK_AppUserReportKey_AppUser] FOREIGN KEY ([UserId]) REFERENCES [dbo].[AppUser] ([UserId])
)
GO
-- The reporting grain: one row per user, Taipei date, project and model.
CREATE OR ALTER VIEW [dbo].[vTokenUsageDaily]
AS
-- CacheCreationTokens already holds the 1-hour cache writes, so the totals do not add CacheCreation1hTokens.
SELECT
	[UserId],
	[UsageDate],
	[Project],
	[Model],
	SUM([InputTokens]) AS [InputTokens],
	SUM([CacheCreationTokens]) AS [CacheCreationTokens],
	SUM([CacheReadTokens]) AS [CacheReadTokens],
	SUM([OutputTokens]) AS [OutputTokens],
	SUM([InputTokens] + [CacheCreationTokens] + [CacheReadTokens]) AS [TotalInputTokens],
	SUM([CostUsd]) AS [CostUsd],
	CAST(MAX(CASE WHEN [CostUsd] IS NULL THEN 1 ELSE 0 END) AS bit) AS [HasUnpricedUsage]
FROM [dbo].[TokenUsageMessage]
GROUP BY [UserId], [UsageDate], [Project], [Model]
GO
-- Starting prices: Anthropic first-party API rates as read on 2026-12-17 (pricing table cached 2026-11-03).
-- Claude Haiku 5.5 is priced for prompts of 100K tokens or fewer ($0.50 / $2.50 above that). Check against
-- https://claude.com/pricing before use.
IF NOT EXISTS (SELECT 1 FROM [dbo].[ModelPrice])
INSERT INTO [dbo].[ModelPrice] ([Model], [EffectiveDate], [InputPerMTok], [CacheWritePerMTok], [CacheWrite1hPerMTok], [CacheReadPerMTok], [OutputPerMTok])
VALUES
	(N'claude-fable-5-2', '2026-01-01', 8, 10, 16, 0.2, 40),
	(N'claude-fable-5-1', '2026-01-01', 10, 12.5, 20, 0.25, 50),
	(N'claude-opus-5-5', '2026-01-01', 4, 5, 8, 0.2, 20),
	(N'claude-opus-5', '2026-01-01', 5, 6.25, 10, 0.5, 25),
	(N'claude-sonnet-5-5', '2026-01-01', 2, 2.5, 4, 0.1, 10),
	(N'claude-sonnet-5', '2026-01-01', 2, 2.5, 4, 0.2, 10),
	(N'claude-haiku-5-5', '2026-01-01', 0.1, 0.125, 0.2, 0.01, 0.5),
	(N'claude-haiku-4-5', '2026-01-01', 1, 1.25, 2, 0.1, 5)
GO
