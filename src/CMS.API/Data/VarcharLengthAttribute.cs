using System.ComponentModel.DataAnnotations;
using System.Text;

namespace CMS.API.Data;

/// <summary>
/// Limits a value stored in a varchar column of the CMS database (collation Chinese_Taiwan_Stroke_CI_AS,
/// code page 950): the length counts bytes, a Chinese character takes two, and a character the code
/// page cannot hold would be saved as '?', so it is refused. The value is checked trimmed.
/// </summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class VarcharLengthAttribute(int maximumBytes) : ValidationAttribute
{
    private static readonly Encoding CodePage950 = CreateEncoding();

    private static Encoding CreateEncoding()
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        return Encoding.GetEncoding(950, EncoderFallback.ExceptionFallback, DecoderFallback.ExceptionFallback);
    }

    public override bool IsValid(object? value)
    {
        if (value is not string text)
            return true;
        try
        {
            return CodePage950.GetByteCount(text.Trim()) <= maximumBytes;
        }
        catch (EncoderFallbackException)
        {
            return false;
        }
    }
}
