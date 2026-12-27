using System.Globalization;
using System.Text;

namespace MdReader;

/// <summary>A file as it was read: the original bytes are kept so that unchanged text is written back verbatim.</summary>
public sealed record DecodedText(string Text, Encoding Encoding, byte[] Preamble, byte[] Bytes, bool IsReadOnly)
{
    public string EncodingName => Encoding.CodePage switch
    {
        65001 => Preamble.Length > 0 ? "UTF-8 BOM" : "UTF-8",
        1200 => "UTF-16 LE",
        1201 => "UTF-16 BE",
        var codePage => $"Windows-{codePage}",
    };
}

public static class TextFileCodec
{
    static TextFileCodec() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    public static DecodedText Empty { get; } = new("", Strict(65001), [], [], IsReadOnly: false);

    public static DecodedText Decode(byte[] bytes, int? ansiCodePage = null)
    {
        foreach (var codePage in new[] { 65001, 1200, 1201 })
        {
            var preamble = Encoding.GetEncoding(codePage).GetPreamble();
            if (bytes.AsSpan().StartsWith(preamble))
            {
                return TryDecode(bytes, preamble, Strict(codePage)) ?? Unreadable(bytes);
            }
        }

        if (bytes.Contains((byte)0))
        {
            return Unreadable(bytes);
        }

        return TryDecode(bytes, [], Strict(65001))
            ?? TryDecode(bytes, [], Strict(ansiCodePage ?? SystemAnsiCodePage()))
            ?? Unreadable(bytes);
    }

    /// <exception cref="EncoderFallbackException">The text has characters the encoding cannot store.</exception>
    public static byte[] Encode(string text, DecodedText format) => [.. format.Preamble, .. format.Encoding.GetBytes(text)];

    public static DecodedText AsUtf8(DecodedText format) => format with { Encoding = Strict(65001), Preamble = [] };

    private static Encoding Strict(int codePage) => codePage == 65001
        ? new UTF8Encoding(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true)
        : Encoding.GetEncoding(codePage, EncoderFallback.ExceptionFallback, DecoderFallback.ExceptionFallback);

    /// <summary>Accepts an encoding only when re-encoding the text reproduces the file exactly.</summary>
    private static DecodedText? TryDecode(byte[] bytes, byte[] preamble, Encoding encoding)
    {
        try
        {
            var text = encoding.GetString(bytes, preamble.Length, bytes.Length - preamble.Length);
            var roundTrips = encoding.GetBytes(text).AsSpan().SequenceEqual(bytes.AsSpan(preamble.Length));
            return roundTrips && !text.Contains('\0') ? new(text, encoding, preamble, bytes, IsReadOnly: false) : null;
        }
        catch (ArgumentException)
        {
            // Both fallback exceptions derive from ArgumentException.
            return null;
        }
    }

    private static DecodedText Unreadable(byte[] bytes) =>
        new(Encoding.UTF8.GetString(bytes).Replace('\0', '\uFFFD'), Strict(65001), [], bytes, IsReadOnly: true);

    private static int SystemAnsiCodePage()
    {
        var codePage = CultureInfo.CurrentCulture.TextInfo.ANSICodePage;
        return codePage is 0 or 65001 ? 1252 : codePage;
    }
}
