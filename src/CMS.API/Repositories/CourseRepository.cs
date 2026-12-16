using System.Data.Common;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

public class CourseRepository(IDbConnectionFactory db, IRowAuditWriter audit) : ICourseRepository
{
    private const string Table = "Course";

    /// <summary>
    /// The Course columns, in table order, for RowAudit. Certifications and job categories live in their own tables
    /// and are not among them.
    /// </summary>
    private sealed class AuditRow
    {
        public int Pkid { get; set; }
        public string Title { get; set; } = "";
        public string? OfficialTitle { get; set; }
        public string CourseId { get; set; } = "";
        public string ProdCourseId { get; set; } = "";
        public string FriendlyUrl { get; set; } = "";
        public int DisplayOrder { get; set; }
        public short Partner_pkid { get; set; }
        public short? CourseGroup_pkid { get; set; }
        public byte PublishStatus_pkid { get; set; }
        public DateOnly ScheduleOn { get; set; }
        public DateOnly ScheduleOff { get; set; }
        public short Hour { get; set; }
        public decimal ListPrice { get; set; }
        public decimal LearningCredit { get; set; }
        public string? Material { get; set; }
        public string? Objective { get; set; }
        public string? Target { get; set; }
        public string? Prerequisites { get; set; }
        public string? Outline { get; set; }
        public string? TowardCertOrExam { get; set; }
        public string? Note { get; set; }
        public string? OtherInfo { get; set; }
        public bool CanRepeat { get; set; }
    }

    private static Task<AuditRow?> ReadAuditRowAsync(DbConnection connection, DbTransaction transaction, int pkid) =>
        AuditSnapshot.ReadAsync<AuditRow>(connection, transaction, Table, "pkid = @pkid", new { pkid });

    private const string ListColumns = """
        c.pkid, c.DisplayOrder, c.CourseId, c.ProdCourseId, c.Title,
        c.ScheduleOn, c.ScheduleOff, c.Hour, c.ListPrice, c.LearningCredit, c.CanRepeat
        """;

    private const string Joins = """
        FROM Course c
        JOIN Partner p ON p.pkid = c.Partner_pkid
        LEFT JOIN CourseGroup g ON g.pkid = c.CourseGroup_pkid
        JOIN PublishStatus s ON s.pkid = c.PublishStatus_pkid
        """;

    private const string LookupColumns = """
        p.pkid AS Pkid, p.Name,
        g.pkid AS Pkid, g.Description,
        s.pkid AS Pkid, s.Description
        """;

    private const string SplitOn = "Pkid,Pkid,Pkid";

    public async Task<IEnumerable<CourseListItem>> QueryAsync(CourseQuery query)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<CourseListItem, PartnerLookup, CourseGroupLookup, PublishStatusLookup, CourseListItem>(
            $"""
            SELECT {ListColumns}, {LookupColumns}
            {Joins}
            WHERE (@Keyword IS NULL OR c.Title LIKE @Keyword OR c.OfficialTitle LIKE @Keyword
                   OR c.CourseId LIKE @Keyword OR c.ProdCourseId LIKE @Keyword OR c.FriendlyUrl LIKE @Keyword)
              AND (@PartnerPkid IS NULL OR c.Partner_pkid = @PartnerPkid)
              AND (@CourseGroupPkid IS NULL OR c.CourseGroup_pkid = @CourseGroupPkid)
              AND (@PublishStatusPkid IS NULL OR c.PublishStatus_pkid = @PublishStatusPkid)
              AND (@ScheduleOnFrom IS NULL OR c.ScheduleOn >= @ScheduleOnFrom)
              AND (@ScheduleOnTo IS NULL OR c.ScheduleOn <= @ScheduleOnTo)
              AND (@ScheduleOffFrom IS NULL OR c.ScheduleOff >= @ScheduleOffFrom)
              AND (@ScheduleOffTo IS NULL OR c.ScheduleOff <= @ScheduleOffTo)
              AND (@CanRepeat IS NULL OR c.CanRepeat = @CanRepeat)
            ORDER BY c.DisplayOrder, c.pkid DESC
            """,
            (course, partner, group, status) =>
            {
                course.Partner = partner;
                course.CourseGroup = group;
                course.PublishStatus = status;
                return course;
            },
            new
            {
                Keyword = SqlHelper.ToLikePattern(query.Keyword),
                query.PartnerPkid,
                query.CourseGroupPkid,
                query.PublishStatusPkid,
                ScheduleOnFrom = ToDateTime(query.ScheduleOnFrom),
                ScheduleOnTo = ToDateTime(query.ScheduleOnTo),
                ScheduleOffFrom = ToDateTime(query.ScheduleOffFrom),
                ScheduleOffTo = ToDateTime(query.ScheduleOffTo),
                query.CanRepeat,
            },
            splitOn: SplitOn);
    }

    /// <summary>Typed as DateTime so a null filter still reaches SQL Server as a typed NULL.</summary>
    private static DateTime? ToDateTime(DateOnly? date) => date?.ToDateTime(TimeOnly.MinValue);

    public async Task<Course?> GetAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        var course = (await connection.QueryAsync<Course, PartnerLookup, CourseGroupLookup, PublishStatusLookup, Course>(
            $"""
            SELECT {ListColumns}, c.OfficialTitle, c.FriendlyUrl, c.Material, c.Objective, c.Target,
                   c.Prerequisites, c.Outline, c.TowardCertOrExam, c.Note, c.OtherInfo,
                   {LookupColumns}
            {Joins}
            WHERE c.pkid = @pkid
            """,
            (course, partner, group, status) =>
            {
                course.Partner = partner;
                course.CourseGroup = group;
                course.PublishStatus = status;
                return course;
            },
            new { pkid },
            splitOn: SplitOn)).SingleOrDefault();
        if (course is null)
            return null;

        course.Certifications = (await connection.QueryAsync<CertificationLookup>("""
            SELECT x.pkid, RTRIM(x.Title) AS Title, p.Name AS PartnerName
            FROM CourseInCertification ci
            JOIN Certification x ON x.pkid = ci.Certification_pkid
            JOIN Partner p ON p.pkid = x.Partner_pkid
            WHERE ci.Course_pkid = @pkid
            ORDER BY p.DisplayOrder, p.Name, x.Title
            """, new { pkid })).ToList();
        course.JobCategories = (await connection.QueryAsync<JobCategoryLookup>("""
            SELECT j.pkid, j.Description
            FROM CourseJobCategories cj
            JOIN JobCategory j ON j.pkid = cj.JobCategory_pkid
            WHERE cj.Course_pkid = @pkid
            ORDER BY j.pkid
            """, new { pkid })).ToList();

        var counts = await connection.QuerySingleAsync<(int Faq, int Links, int Hot)>("""
            SELECT (SELECT COUNT(*) FROM CourseFAQ WHERE Course_pkid = @pkid),
                   (SELECT COUNT(*) FROM CourseRelatedLink WHERE Course_pkid = @pkid),
                   (SELECT COUNT(*) FROM HotCourse WHERE Course_pkid = @pkid)
            """, new { pkid });
        (course.FaqCount, course.RelatedLinkCount, course.HotCourseCount) = counts;
        return course;
    }

    public async Task<int> CreateAsync(CourseRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var pkid = await connection.QuerySingleAsync<int>("""
            INSERT INTO Course (Title, OfficialTitle, CourseId, ProdCourseId, FriendlyUrl, DisplayOrder, Partner_pkid,
                CourseGroup_pkid, PublishStatus_pkid, ScheduleOn, ScheduleOff, Hour, ListPrice, LearningCredit,
                Material, Objective, Target, Prerequisites, Outline, TowardCertOrExam, Note, CanRepeat, OtherInfo)
            VALUES (@Title, @OfficialTitle, @CourseId, @ProdCourseId, @FriendlyUrl, @DisplayOrder, @PartnerPkid,
                @CourseGroupPkid, @PublishStatusPkid, @ScheduleOn, @ScheduleOff, @Hour, @ListPrice, @LearningCredit,
                @Material, @Objective, @Target, @Prerequisites, @Outline, @TowardCertOrExam, @Note, @CanRepeat, @OtherInfo);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, Parameters(request), transaction);
        await ReplaceLinksAsync(connection, transaction, pkid, request);
        var row = await ReadAuditRowAsync(connection, transaction, pkid);
        await audit.LogInsertAsync(Table, row!, connection, transaction);
        await transaction.CommitAsync();
        return pkid;
    }

    public async Task<CourseUpdateResult> UpdateAsync(CourseRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var before = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        if (before is null)
            return CourseUpdateResult.NotFound;
        if (!string.Equals(before.CourseId.Trim(), request.CourseId, StringComparison.Ordinal))
            return CourseUpdateResult.CourseIdChanged;

        // CourseId is set only to trim stored padding; it is otherwise the value it already has.
        await connection.ExecuteAsync("""
            UPDATE Course
            SET Title = @Title, OfficialTitle = @OfficialTitle, CourseId = @CourseId, ProdCourseId = @ProdCourseId,
                FriendlyUrl = @FriendlyUrl, DisplayOrder = @DisplayOrder, Partner_pkid = @PartnerPkid,
                CourseGroup_pkid = @CourseGroupPkid, PublishStatus_pkid = @PublishStatusPkid,
                ScheduleOn = @ScheduleOn, ScheduleOff = @ScheduleOff, Hour = @Hour, ListPrice = @ListPrice,
                LearningCredit = @LearningCredit, Material = @Material, Objective = @Objective, Target = @Target,
                Prerequisites = @Prerequisites, Outline = @Outline, TowardCertOrExam = @TowardCertOrExam,
                Note = @Note, CanRepeat = @CanRepeat, OtherInfo = @OtherInfo
            WHERE pkid = @Pkid
            """, Parameters(request), transaction);
        await ReplaceLinksAsync(connection, transaction, request.Pkid, request);
        var after = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        await audit.LogUpdateAsync(Table, before, after!, connection, transaction);
        await transaction.CommitAsync();
        return CourseUpdateResult.Updated;
    }

    public async Task<bool> DeleteAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var row = await ReadAuditRowAsync(connection, transaction, pkid);
        if (row is null)
            return false;

        await connection.ExecuteAsync("DELETE FROM Course WHERE pkid = @pkid", new { pkid }, transaction);
        await audit.LogDeleteAsync(Table, row, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }

    private static async Task ReplaceLinksAsync(DbConnection connection, DbTransaction transaction, int pkid, CourseRequest request)
    {
        await connection.ExecuteAsync(
            "DELETE FROM CourseInCertification WHERE Course_pkid = @pkid; DELETE FROM CourseJobCategories WHERE Course_pkid = @pkid",
            new { pkid }, transaction);
        await connection.ExecuteAsync(
            "INSERT INTO CourseInCertification (Course_pkid, Certification_pkid) VALUES (@pkid, @certification)",
            request.CertificationPkids.Distinct().Select(certification => new { pkid, certification }), transaction);
        await connection.ExecuteAsync(
            "INSERT INTO CourseJobCategories (Course_pkid, JobCategory_pkid) VALUES (@pkid, @jobCategory)",
            request.JobCategoryPkids.Distinct().Select(jobCategory => new { pkid, jobCategory }), transaction);
    }

    /// <summary>CourseId and ProdCourseId are varchar columns, so they are sent as varchar.</summary>
    private static object Parameters(CourseRequest request) => new
    {
        request.Pkid,
        request.Title,
        request.OfficialTitle,
        CourseId = new DbString { Value = request.CourseId, IsAnsi = true, Length = 50 },
        ProdCourseId = new DbString { Value = request.ProdCourseId, IsAnsi = true, Length = 50 },
        request.FriendlyUrl,
        request.DisplayOrder,
        request.PartnerPkid,
        request.CourseGroupPkid,
        request.PublishStatusPkid,
        request.ScheduleOn,
        request.ScheduleOff,
        Hour = (short?)request.Hour,
        request.ListPrice,
        request.LearningCredit,
        request.Material,
        request.Objective,
        request.Target,
        request.Prerequisites,
        request.Outline,
        request.TowardCertOrExam,
        request.Note,
        request.CanRepeat,
        request.OtherInfo,
    };
}
