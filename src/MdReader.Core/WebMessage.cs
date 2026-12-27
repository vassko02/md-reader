using System.Text.Json;

namespace MdReader;

public enum EditorCommand { New, Open, Save, SaveAs }

/// <summary>Messages the page may send. None of them carries a file path.</summary>
public abstract record WebMessage
{
    private const int MaxJsonLength = 100 * 1024 * 1024;

    public sealed record Ready : WebMessage;
    public sealed record Drop : WebMessage;
    public sealed record Command(EditorCommand Name) : WebMessage;
    public sealed record OpenExternal(string Url) : WebMessage;
    public sealed record Changed(int DocumentId, string Text) : WebMessage;
    public sealed record Content(int DocumentId, int RequestId, string Text) : WebMessage;

    public static WebMessage? Parse(string json)
    {
        if (json.Length > MaxJsonLength)
        {
            return null;
        }

        try
        {
            using var document = JsonDocument.Parse(json);
            return Read(document.RootElement);
        }
        // Unpaired surrogates: Parse throws ArgumentException for a literal one, GetString
        // InvalidOperationException for an escaped one.
        catch (Exception exception) when (exception is JsonException or ArgumentException or InvalidOperationException)
        {
            return null;
        }
    }

    private static WebMessage? Read(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object)
        {
            return null;
        }

        return String(root, "type") switch
        {
            "ready" => new Ready(),
            "drop" => new Drop(),
            "command" => String(root, "name") switch
            {
                "new" => new Command(EditorCommand.New),
                "open" => new Command(EditorCommand.Open),
                "save" => new Command(EditorCommand.Save),
                "saveAs" => new Command(EditorCommand.SaveAs),
                _ => null,
            },
            "openExternal" => String(root, "url") is { } url ? new OpenExternal(url) : null,
            "changed" => Number(root, "docId") is { } id && String(root, "text") is { } text ? new Changed(id, text) : null,
            "content" => Number(root, "docId") is { } id && Number(root, "requestId") is { } request && String(root, "text") is { } text
                ? new Content(id, request, text)
                : null,
            _ => null,
        };
    }

    private static string? String(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static int? Number(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number)
            ? number
            : null;
}
