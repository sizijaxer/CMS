USE [CMS]
GO
/*
  Menu tables and the starting menu. Run it once, before starting the version that reads them, but not on the real
  database until the whole menu feature is done (issue #10): starting items added here later would be left out.
  Safe to run again: tables are created only if missing, and the starting rows are added only while the menu is
  empty, so later edits are kept. The file is UTF-8: with sqlcmd, use -f 65001.
*/
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO
-- A heading in the sidebar.
IF OBJECT_ID(N'dbo.MenuGroup') IS NULL
CREATE TABLE [dbo].[MenuGroup](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[LabelZh] [nvarchar](100) NOT NULL,
	[LabelEn] [nvarchar](100) NOT NULL,
	[DisplayOrder] [int] NOT NULL,
 CONSTRAINT [PK_MenuGroup] PRIMARY KEY CLUSTERED ([pkid] ASC)
)
GO
-- A page in the sidebar. Route is one of the API's fixed pages (MenuPages).
IF OBJECT_ID(N'dbo.MenuItem') IS NULL
CREATE TABLE [dbo].[MenuItem](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[MenuGroupPkid] [int] NOT NULL,
	[LabelZh] [nvarchar](100) NOT NULL,
	[LabelEn] [nvarchar](100) NOT NULL,
	[Route] [nvarchar](200) NOT NULL,
	[Icon] [varchar](50) NOT NULL,
	[DisplayOrder] [int] NOT NULL,
 CONSTRAINT [PK_MenuItem] PRIMARY KEY CLUSTERED ([pkid] ASC),
 CONSTRAINT [UQ_MenuItem_Route] UNIQUE ([Route]),
 CONSTRAINT [FK_MenuItem_MenuGroup] FOREIGN KEY ([MenuGroupPkid]) REFERENCES [dbo].[MenuGroup] ([pkid])
)
GO
-- The items each role sees. Admin sees every item by rule and has no rows here.
IF OBJECT_ID(N'dbo.AppRoleMenuItem') IS NULL
CREATE TABLE [dbo].[AppRoleMenuItem](
	[pkid] [int] IDENTITY(1,1) NOT NULL,
	[RoleId] [nvarchar](200) NOT NULL,
	[MenuItemPkid] [int] NOT NULL,
 CONSTRAINT [PK_AppRoleMenuItem] PRIMARY KEY CLUSTERED ([RoleId] ASC, [MenuItemPkid] ASC),
 CONSTRAINT [FK_AppRoleMenuItem_AppRole] FOREIGN KEY ([RoleId]) REFERENCES [dbo].[AppRole] ([RoleId]),
 CONSTRAINT [FK_AppRoleMenuItem_MenuItem] FOREIGN KEY ([MenuItemPkid]) REFERENCES [dbo].[MenuItem] ([pkid])
)
GO
-- The starting menu, all or nothing.
SET XACT_ABORT ON
GO
IF NOT EXISTS (SELECT 1 FROM [dbo].[MenuGroup])
BEGIN
	BEGIN TRANSACTION;

	INSERT INTO [dbo].[MenuGroup] ([LabelZh], [LabelEn], [DisplayOrder]) VALUES
		(N'系統管理', N'Admin', 1),
		(N'課程管理', N'Course', 2),
		(N'首頁', N'Home', 3);

	INSERT INTO [dbo].[MenuItem] ([MenuGroupPkid], [LabelZh], [LabelEn], [Route], [Icon], [DisplayOrder])
	SELECT g.[pkid], v.[LabelZh], v.[LabelEn], v.[Route], v.[Icon], v.[DisplayOrder]
	FROM (VALUES
		(N'Admin', N'角色', N'AppRole', N'/app-roles', 'pi-id-card', 1),
		(N'Admin', N'使用者', N'AppUser', N'/app-users', 'pi-users', 2),
		(N'Admin', N'發布狀態', N'PublishStatus', N'/publish-statuses', 'pi-flag', 3),
		(N'Admin', N'選單維護', N'Menu', N'/menus', 'pi-list', 4),
		(N'Admin', N'選單權限', N'Menu Authorization', N'/menu-authorizations', 'pi-key', 5),
		(N'Course', N'合作廠商', N'Partner', N'/partners', 'pi-building', 1),
		(N'Course', N'課程群組', N'CourseGroup', N'/course-groups', 'pi-sitemap', 2),
		(N'Course', N'課程', N'Course', N'/courses', 'pi-book', 3),
		(N'Home', N'上稿作業', N'FeaturedPromoItem', N'/featured-promo-items', 'pi-calendar', 1)
	) v ([GroupLabelEn], [LabelZh], [LabelEn], [Route], [Icon], [DisplayOrder])
	JOIN [dbo].[MenuGroup] g ON g.[LabelEn] = v.[GroupLabelEn];

	-- What every user saw before: the Course and Home pages.
	INSERT INTO [dbo].[AppRoleMenuItem] ([RoleId], [MenuItemPkid])
	SELECT r.[RoleId], i.[pkid]
	FROM [dbo].[AppRole] r
	CROSS JOIN [dbo].[MenuItem] i
	JOIN [dbo].[MenuGroup] g ON g.[pkid] = i.[MenuGroupPkid]
	WHERE r.[RoleId] <> N'Admin' AND g.[LabelEn] IN (N'Course', N'Home');

	COMMIT;
END
GO
