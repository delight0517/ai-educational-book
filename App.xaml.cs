using System.IO;
using System.Text.Json;
using System.Windows;

namespace AiEducationalBook;

public partial class App : Application
{
    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        var args = e.Args;
        var roundTripIndex = Array.IndexOf(args, "--headless-roundtrip");
        if (roundTripIndex >= 0)
        {
            ShutdownMode = ShutdownMode.OnExplicitShutdown;
            var sourcePath = GetArgument(args, "--headless-source");
            var outputPath = GetArgument(args, "--headless-output");
            var reportPath = GetArgument(args, "--headless-report");
            try
            {
                if (sourcePath is null || outputPath is null || reportPath is null)
                    throw new ArgumentException("--headless-roundtrip requires --headless-source, --headless-output, and --headless-report.");
                var report = HeadlessDocumentRoundTrip.Run(sourcePath, outputPath);
                WriteReport(reportPath, report);
                Shutdown(report.Passed ? 0 : 1);
            }
            catch (Exception ex)
            {
                if (reportPath is not null)
                    WriteReport(reportPath, new { passed = false, error = ex.GetType().Name, message = ex.Message });
                Shutdown(1);
            }
            return;
        }

        var smokeIndex = Array.IndexOf(args, "--smoke-test");
        if (smokeIndex >= 0)
        {
            ShutdownMode = ShutdownMode.OnExplicitShutdown;
            var reportPath = GetArgument(args, "--smoke-report") ?? Path.Combine(Path.GetTempPath(), "ai-educational-book-smoke.json");
            var docxPath = GetArgument(args, "--smoke-docx");
            MainWindow? window = null;
            try
            {
                window = new MainWindow();
                var report = await window.RunSmokeChecksAsync(docxPath);
                WriteReport(reportPath, report);
                window.Close();
                Shutdown(report.Passed ? 0 : 1);
            }
            catch (Exception ex)
            {
                try { window?.Close(); } catch { }
                WriteReport(reportPath, new { passed = false, error = ex.GetType().Name, message = ex.Message });
                Shutdown(1);
            }
            return;
        }

        var main = new MainWindow();
        MainWindow = main;
        main.Show();
    }

    private static void WriteReport<T>(string reportPath, T report)
    {
        var fullPath = Path.GetFullPath(reportPath);
        Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);
        File.WriteAllText(fullPath, JsonSerializer.Serialize(report, new JsonSerializerOptions { WriteIndented = true }));
    }

    private static string? GetArgument(string[] args, string name)
    {
        var index = Array.IndexOf(args, name);
        return index >= 0 && index + 1 < args.Length ? args[index + 1] : null;
    }
}
