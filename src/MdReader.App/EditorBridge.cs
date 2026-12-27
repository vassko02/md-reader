using System.Text.Json;
using Microsoft.Web.WebView2.Wpf;

namespace MdReader;

/// <summary>Messages to the page and the latest text it reported.</summary>
internal sealed class EditorBridge(WebView2 browser, DocumentSession session)
{
    private static readonly TimeSpan ReplyTimeout = TimeSpan.FromSeconds(3);

    private TaskCompletionSource<string>? _pending;
    private int _requestId;

    public string LastText { get; private set; } = "";

    /// <summary>Set when the page is gone for good: the last reported text is then all there is.</summary>
    public bool PageLost { get; set; }

    public void Accept(int documentId, string text)
    {
        // Messages about a previous document may still be on their way.
        if (documentId == session.Id)
        {
            LastText = text;
        }
    }

    public void Complete(WebMessage.Content content)
    {
        if (content.DocumentId == session.Id && content.RequestId == _requestId)
        {
            Accept(content.DocumentId, content.Text);
            _pending?.TrySetResult(content.Text);
        }
    }

    /// <summary>Asks for the current text. An older one is never passed off as current.</summary>
    /// <exception cref="TimeoutException">The page did not answer.</exception>
    public async Task<string> RequestTextAsync()
    {
        if (PageLost)
        {
            return LastText;
        }

        _pending = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        Post(new { type = "requestContent", requestId = ++_requestId });
        return await _pending.Task.WaitAsync(ReplyTimeout);
    }

    public void Show(DocumentSession document, string text, string? message)
    {
        LastText = text;
        Post(new
        {
            type = "load",
            docId = document.Id,
            text,
            savedText = document.EditorText,
            readOnly = document.Content.IsReadOnly,
            fileName = document.Name,
            path = document.Path,
            format = document.Format,
            message,
        });
    }

    public void Saved(DocumentSession document) =>
        Post(new { type = "saved", savedText = document.EditorText, path = document.Path, format = document.Format });

    public void Notify(string message) => Post(new { type = "notice", message });

    private void Post(object message) => browser.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(message));
}
