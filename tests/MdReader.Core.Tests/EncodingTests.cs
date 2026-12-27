using System.Text;

namespace MdReader.Tests;

public sealed class EncodingTests : IDisposable
{
    private readonly TempFolder _folder = new();

    public void Dispose() => _folder.Dispose();

    public static TheoryData<byte[], string> Files => new()
    {
        { "# Café\r\nnaïve\r\n"u8.ToArray(), "UTF-8" },
        { [0xEF, 0xBB, 0xBF, .. "a\nb"u8], "UTF-8 BOM" },
        { [0xFF, 0xFE, .. Encoding.Unicode.GetBytes("ő\r\nb\n")], "UTF-16 LE" },
        { [0xFE, 0xFF, .. Encoding.BigEndianUnicode.GetBytes("ű")], "UTF-16 BE" },
        { [0xE1, 0x72, 0x76, 0xED, 0x7A, 0x0D, 0x0A, 0xF5], "Windows-1250" },
        { "mixed\r\nendings\nhere\r.\r\n\r\n"u8.ToArray(), "UTF-8" },
    };

    [Theory]
    [MemberData(nameof(Files))]
    public void SavingUnchangedTextKeepsEveryByte(byte[] bytes, string encodingName)
    {
        var session = new DocumentSession();
        session.Open(_folder.Write("source.md", bytes));
        var copy = Path.Combine(_folder.Root, "copy.md");

        Assert.False(session.IsModified(session.EditorText));
        session.Save(session.EditorText, copy);

        Assert.Equal(bytes, File.ReadAllBytes(copy));
        if (encodingName != "Windows-1250")
        {
            Assert.Equal(encodingName, session.Content.EncodingName);
        }
    }

    [Fact]
    public void EditingKeepsBomEncodingAndLineEndings()
    {
        var session = new DocumentSession();
        var path = _folder.Write("a.md", [0xEF, 0xBB, 0xBF, .. "one\r\ntwo\nthree\r\n"u8]);
        session.Open(path);

        session.Save("one\nTWO\nnew\nthree\n", path);

        Assert.Equal([0xEF, 0xBB, 0xBF, .. "one\r\nTWO\r\nnew\r\nthree\r\n"u8], File.ReadAllBytes(path));
    }

    [Fact]
    public void UntouchedLinesKeepTheirOwnEndings() =>
        Assert.Equal("a\nX\r\nc\rd\n", LineEndings.Restore("a\nb\r\nc\rd\n", "a\nX\nc\nd\n"));

    [Fact]
    public void LegacyEncodingIsKeptWhenEditing()
    {
        var path = _folder.Write("legacy.md", 0xF5, 0x0A);
        var content = TextFileCodec.Decode(File.ReadAllBytes(path), ansiCodePage: 1250);

        Assert.Equal("ő\n", content.Text);
        Assert.Equal<byte>([0xF5, 0x0A, 0xFB], TextFileCodec.Encode("ő\nű", content));
        Assert.ThrowsAny<EncoderFallbackException>(() => TextFileCodec.Encode("漢", content));
    }

    [Theory]
    [InlineData(new byte[] { 0x41, 0x00, 0x42 })]
    [InlineData(new byte[] { 0xEF, 0xBB, 0xBF, 0xC3, 0x28 })]
    public void UndecodableFilesAreReadOnlyAndSavedVerbatim(byte[] bytes)
    {
        var session = new DocumentSession();
        session.Open(_folder.Write("binary.md", bytes));

        Assert.True(session.Content.IsReadOnly);
        Assert.False(session.IsModified("anything"));
        var copy = Path.Combine(_folder.Root, "copy.md");
        session.Save(session.EditorText, copy);
        Assert.Equal(bytes, File.ReadAllBytes(copy));
    }
}
