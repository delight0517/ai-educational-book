using System.Globalization;
using System.IO;
using System.Text;
using System.Windows;
using System.Windows.Documents;
using AiEducationalBook.Modules;

namespace AiEducationalBook;

public sealed record HeadlessRoundTripReport(
    bool Passed,
    string SourcePath,
    string OutputPath,
    int TextCharacterCount,
    bool ExportedTextMatchesImportedText);

public static class HeadlessDocumentRoundTrip
{
    public static HeadlessRoundTripReport Run(string sourcePath, string outputPath)
    {
        var source = Path.GetFullPath(sourcePath);
        var output = Path.GetFullPath(outputPath);
        if (!File.Exists(source)) throw new FileNotFoundException("The source document was not found.", source);
        if (string.Equals(source, output, StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("The output path must differ from the source path.", nameof(outputPath));
        if (File.Exists(output)) throw new IOException("The output file already exists; choose a new path.");

        var extension = Path.GetExtension(source);
        var importedRtf = extension.Equals(".docx", StringComparison.OrdinalIgnoreCase)
            ? DocxTextReader.ReadAsRtf(source)
            : extension.Equals(".rtf", StringComparison.OrdinalIgnoreCase)
                ? File.ReadAllText(source)
                : extension.Equals(".txt", StringComparison.OrdinalIgnoreCase)
                    ? ToRtf(File.ReadAllText(source))
                    : throw new NotSupportedException("Supported source formats are DOCX, RTF, and TXT.");

        var imported = LoadRtf(importedRtf);
        var importedText = new TextRange(imported.ContentStart, imported.ContentEnd).Text;
        if (string.IsNullOrWhiteSpace(importedText))
            throw new InvalidDataException("The source document contains no readable text.");

        using var exportedBytes = new MemoryStream();
        new TextRange(imported.ContentStart, imported.ContentEnd).Save(exportedBytes, DataFormats.Rtf);
        var outputDirectory = Path.GetDirectoryName(output)!;
        Directory.CreateDirectory(outputDirectory);
        var temporaryOutput = Path.Combine(outputDirectory, $".{Path.GetFileName(output)}.{Guid.NewGuid():N}.tmp");
        try
        {
            File.WriteAllBytes(temporaryOutput, exportedBytes.ToArray());
            File.Move(temporaryOutput, output);
        }
        finally
        {
            if (File.Exists(temporaryOutput)) File.Delete(temporaryOutput);
        }

        var reopened = LoadRtf(File.ReadAllText(output));
        var exportedText = new TextRange(reopened.ContentStart, reopened.ContentEnd).Text;
        var matches = string.Equals(importedText, exportedText, StringComparison.Ordinal);
        return new HeadlessRoundTripReport(matches, source, output, importedText.Length, matches);
    }

    private static FlowDocument LoadRtf(string rtf)
    {
        var document = new FlowDocument();
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes(rtf));
        new TextRange(document.ContentStart, document.ContentEnd).Load(stream, DataFormats.Rtf);
        return document;
    }

    private static string ToRtf(string text)
    {
        var builder = new StringBuilder("{\\rtf1\\ansi\\deff0\\fs24 ");
        for (var index = 0; index < text.Length; index++)
        {
            var character = text[index];
            if (character == '\r' && index + 1 < text.Length && text[index + 1] == '\n')
            {
                builder.Append("\\par ");
                index++;
            }
            else if (character == '\n')
            {
                builder.Append("\\par ");
            }
            else if (character == '\t')
            {
                builder.Append("\\tab ");
            }
            else if (character is '\\' or '{' or '}')
            {
                builder.Append('\\').Append(character);
            }
            else if (character <= 0x7f)
            {
                builder.Append(character);
            }
            else
            {
                builder.Append("\\u").Append(unchecked((short)character).ToString(CultureInfo.InvariantCulture)).Append('?');
            }
        }
        return builder.Append('}').ToString();
    }
}
