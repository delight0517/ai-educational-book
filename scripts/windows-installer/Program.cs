using System.Diagnostics;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using Microsoft.Win32;
using System.Windows.Forms;

namespace AiebSetup;

internal static class Program
{
    private const string PayloadResource = "AiebSetupPayload.zip";
    private const long MinimumAppBytes = 75L * 1024 * 1024;

    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length == 1 && args[0].Equals("--verify-package", StringComparison.OrdinalIgnoreCase))
        {
            try { ValidateEmbeddedPayload(); return 0; }
            catch { return 1; }
        }

        if (args.Length > 0 && args[0].Equals("--app-update", StringComparison.OrdinalIgnoreCase))
        {
            var failureRecorded = false;
            try
            {
                ValidateEmbeddedPayload();
                try
                {
                    return RunInAppUpdate(args, ref failureRecorded);
                }
                finally
                {
                    ScheduleUpdateStageCleanup();
                }
            }
            catch (Exception error)
            {
                if (!failureRecorded)
                    RecordUpdateFailure("helper-install", GetArgumentValue(args, "--version"), error);
                MessageBox.Show(
                    $"업데이트를 적용하지 못했습니다. 사용자 데이터는 업데이트에서 삭제하지 않습니다.\n\n{error.Message}",
                    "AI Educational Book 업데이트",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return 1;
            }
        }

        try
        {
            ValidateEmbeddedPayload();
            ApplicationConfiguration.Initialize();
            Application.Run(new InstallerForm());
            return 0;
        }
        catch (Exception error)
        {
            MessageBox.Show(
                $"설치 파일을 확인하지 못했습니다. 공식 GitHub 릴리스의 파일인지 확인해 주세요.\n\n{error.Message}",
                "AI Educational Book 설치",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
            return 1;
        }
    }

    private static int RunInAppUpdate(string[] args, ref bool failureRecorded)
    {
        var parentPidText = GetArgumentValue(args, "--parent-pid");
        if (!int.TryParse(parentPidText, out var parentPid) || parentPid <= 0)
            throw new InvalidDataException("업데이트를 시작한 AIEB 프로세스를 확인하지 못했습니다.");

        var targetVersion = GetArgumentValue(args, "--version");
        if (string.IsNullOrWhiteSpace(targetVersion) ||
            !System.Text.RegularExpressions.Regex.IsMatch(
                targetVersion, @"^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9.-]+)?$"))
            throw new InvalidDataException("업데이트 버전 형식이 올바르지 않습니다.");

        var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var installRoot = Path.Combine(localAppData, "AI Educational Book");
        var installedExe = Path.Combine(installRoot, "AiEducationalBook.exe");
        if (!File.Exists(installedExe))
            throw new FileNotFoundException("정본 AIEB가 설치되어 있지 않아 앱 내부 업데이트를 진행할 수 없습니다.", installedExe);
        var parentExited = false;
        var failureStage = "helper-install";
        string? extractedRoot = null;
        try
        {
            try
            {
                using var parent = Process.GetProcessById(parentPid);
                var parentExe = parent.MainModule?.FileName;
                if (string.IsNullOrWhiteSpace(parentExe) ||
                    !Path.GetFullPath(parentExe).Equals(Path.GetFullPath(installedExe), StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("정본 AIEB 설치에서 시작한 업데이트 요청이 아닙니다.");

                if (!parent.WaitForExit(90_000))
                    throw new TimeoutException("AIEB가 안전하게 종료되지 않아 설치를 중단했습니다.");
                parentExited = true;
            }
            catch (ArgumentException)
            {
                // AIEB may exit before the downloaded helper gets scheduled.
                parentExited = true;
            }

            extractedRoot = ExtractPayload();
            var candidateExe = Path.Combine(extractedRoot, "AiEducationalBook.exe");
            var installScript = Path.Combine(extractedRoot, "Install-Windows.ps1");
            if (!File.Exists(candidateExe) || !File.Exists(installScript))
                throw new InvalidDataException("검증된 업데이트 패키지에서 설치 파일을 찾지 못했습니다.");

            using var installer = new Process
            {
                StartInfo = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    WorkingDirectory = extractedRoot,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                }
            };
            foreach (var argument in new[]
            {
                "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", installScript,
                "-CandidateExe", candidateExe, "-SkipLibrarySetup"
            })
                installer.StartInfo.ArgumentList.Add(argument);

            if (!installer.Start())
                throw new InvalidOperationException("AIEB 설치 절차를 시작하지 못했습니다.");

            var outputTask = installer.StandardOutput.ReadToEndAsync();
            var errorTask = installer.StandardError.ReadToEndAsync();
            if (!installer.WaitForExit(10 * 60 * 1000))
            {
                try { installer.Kill(entireProcessTree: true); } catch { }
                throw new TimeoutException("AIEB 설치가 10분 안에 완료되지 않아 중단했습니다.");
            }

            var output = outputTask.GetAwaiter().GetResult();
            var errorOutput = errorTask.GetAwaiter().GetResult();
            if (installer.ExitCode != 0)
            {
                var details = string.Join(Environment.NewLine,
                    new[] { errorOutput, output }.Where(value => !string.IsNullOrWhiteSpace(value)));
                if (details.Length > 3500) details = details[^3500..];
                throw new InvalidOperationException(
                    string.IsNullOrWhiteSpace(details)
                        ? $"설치가 종료 코드 {installer.ExitCode}로 실패했습니다."
                        : details);
            }

            if (!File.Exists(installedExe))
                throw new FileNotFoundException("업데이트 후 정본 AIEB 실행 파일이 없습니다.", installedExe);

            failureStage = "helper-restart";
            using var updatedApp = Process.Start(new ProcessStartInfo(installedExe) { UseShellExecute = true })
                ?? throw new InvalidOperationException("업데이트한 AIEB를 다시 열지 못했습니다.");
            var opened = false;
            for (var attempt = 0; attempt < 30; attempt++)
            {
                if (updatedApp.HasExited) break;
                updatedApp.Refresh();
                if (updatedApp.MainWindowHandle != IntPtr.Zero)
                {
                    opened = true;
                    break;
                }
                Thread.Sleep(500);
            }

            if (opened)
            {
                MaintainInstallRegistrationAndCleanupDuplicates(installRoot, targetVersion);
                return 0;
            }

            try
            {
                if (!updatedApp.HasExited) updatedApp.Kill(entireProcessTree: true);
            }
            catch { }
            if (!TryRestoreLatestVerifiedRollback(installedExe, installRoot))
                throw new InvalidOperationException(
                    "새 버전 창이 열리지 않았고 검증된 이전 버전 복구에도 실패했습니다. 복구 폴더를 보존했습니다.");

            throw new InvalidOperationException(
                "새 버전 창이 열리지 않아 검증된 이전 버전을 복구했습니다.");
        }
        catch (Exception error)
        {
            RecordUpdateFailure(failureStage, targetVersion, error);
            failureRecorded = true;
            if (parentExited && File.Exists(installedExe))
            {
                try { Process.Start(new ProcessStartInfo(installedExe) { UseShellExecute = true }); }
                catch { /* The install receipt and two verified rollback copies remain available. */ }
            }
            throw;
        }
        finally
        {
            if (!string.IsNullOrWhiteSpace(extractedRoot) && Directory.Exists(extractedRoot))
            {
                try { Directory.Delete(extractedRoot, recursive: true); } catch { }
            }
        }
    }


    private static void RecordUpdateFailure(string stage, string? target, Exception error)
    {
        try
        {
            static string SafeVersion(string? raw) =>
                Version.TryParse(raw, out var version) && version.Build >= 0
                    ? version.ToString(3)
                    : "unknown";

            var root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "AI Educational Book");
            var installed = Path.Combine(root, "AiEducationalBook.exe");
            var installedVersion = File.Exists(installed)
                ? FileVersionInfo.GetVersionInfo(installed).ProductVersion
                : null;
            var outbox = Path.Combine(root, "update-diagnostics", "outbox");
            Directory.CreateDirectory(outbox);
            var final = Path.Combine(outbox, $"helper-{Guid.NewGuid():N}.json");
            var temp = final + ".tmp";
            var detail = new
            {
                schema_version = 1,
                stage,
                code = stage == "helper-restart" ? "restart-failed" : "installer-failed",
                installed = SafeVersion(installedVersion),
                target = SafeVersion(target),
                os_code = (error.GetBaseException() as System.ComponentModel.Win32Exception)?.NativeErrorCode
            };
            File.WriteAllBytes(temp, System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(detail));
            File.Move(temp, final);
        }
        catch (Exception) { /* Diagnostic availability must not affect recovery. */ }
    }

    private const string UninstallRegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall";
    private const string AiebDisplayName = "AI Educational Book";

    private static void MaintainInstallRegistrationAndCleanupDuplicates(string canonicalRoot, string targetVersion)
    {
        var results = new List<string>();
        try
        {
            canonicalRoot = NormalizeDirectory(canonicalRoot);
            using var uninstallRoot = Registry.CurrentUser.OpenSubKey(UninstallRegistryPath, writable: true);
            if (uninstallRoot is null)
            {
                AppendMaintenanceLog(canonicalRoot, "FAILED: current-user uninstall registry is unavailable.");
                return;
            }

            var registrations = new List<(string KeyName, string Location)>();
            foreach (var keyName in uninstallRoot.GetSubKeyNames())
            {
                using var entry = uninstallRoot.OpenSubKey(keyName);
                if (entry?.GetValue("DisplayName") is not string name ||
                    !name.Equals(AiebDisplayName, StringComparison.OrdinalIgnoreCase))
                    continue;

                var location = entry.GetValue("InstallLocation") as string;
                if (string.IsNullOrWhiteSpace(location)) continue;
                try { registrations.Add((keyName, NormalizeDirectory(location))); }
                catch { results.Add($"SKIPPED invalid registered path: {keyName}"); }
            }

            var canonicalRegistrations = registrations
                .Where(item => item.Location.Equals(canonicalRoot, StringComparison.OrdinalIgnoreCase))
                .ToArray();
            if (canonicalRegistrations.Length == 0)
            {
                results.Add("FAILED to find the canonical AIEB uninstall registration; no duplicate was removed.");
                AppendMaintenanceLog(canonicalRoot, string.Join(" | ", results));
                return;
            }

            var keeper = canonicalRegistrations
                .FirstOrDefault(item => item.KeyName.Equals(AiebDisplayName, StringComparison.OrdinalIgnoreCase));
            if (string.IsNullOrEmpty(keeper.KeyName)) keeper = canonicalRegistrations[0];

            using (var currentEntry = uninstallRoot.OpenSubKey(keeper.KeyName, writable: true))
            {
                if (currentEntry is null)
                    results.Add("FAILED to update the canonical uninstall registration.");
                else
                {
                    currentEntry.SetValue("DisplayVersion", targetVersion, RegistryValueKind.String);
                    currentEntry.SetValue("InstallLocation", canonicalRoot, RegistryValueKind.String);
                    results.Add($"Updated canonical Windows version record to {targetVersion}.");
                }
            }

            foreach (var duplicateRegistration in canonicalRegistrations.Where(item => item.KeyName != keeper.KeyName))
            {
                try
                {
                    uninstallRoot.DeleteSubKeyTree(duplicateRegistration.KeyName, throwOnMissingSubKey: false);
                    results.Add($"Removed duplicate registry entry for the canonical install.");
                }
                catch { results.Add("FAILED to remove a duplicate registry entry; app files were left untouched."); }
            }

            var visitedLocations = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { canonicalRoot };
            foreach (var registration in registrations)
            {
                if (!visitedLocations.Add(registration.Location)) continue;
                var result = CleanupRegisteredDuplicate(uninstallRoot, registration.KeyName, registration.Location, canonicalRoot);
                results.Add(result);
            }
        }
        catch (Exception error)
        {
            results.Add($"Maintenance failed safely: {error.GetType().Name}: {error.Message}");
        }

        AppendMaintenanceLog(canonicalRoot, string.Join(" | ", results));
    }

    private static string CleanupRegisteredDuplicate(
        RegistryKey uninstallRoot, string registryKeyName, string duplicateRoot, string canonicalRoot)
    {
        var moved = new List<(string Original, string Staged)>();
        var registryEntryRemoved = false;
        string? stageRoot = null;
        try
        {
            duplicateRoot = NormalizeDirectory(duplicateRoot);
            if (duplicateRoot.Equals(canonicalRoot, StringComparison.OrdinalIgnoreCase))
                return "Kept the canonical installation.";
            if (duplicateRoot.StartsWith(@"\\", StringComparison.Ordinal) || !Directory.Exists(duplicateRoot))
                return $"SKIPPED unverified or unavailable installation: {registryKeyName}.";

            var profileRoot = NormalizeDirectory(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile));
            if (!duplicateRoot.StartsWith(profileRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                return $"SKIPPED installation outside this Windows user's profile: {registryKeyName}.";

            if (HasReparsePointInPath(duplicateRoot, profileRoot))
                return $"SKIPPED linked installation path: {registryKeyName}.";

            foreach (var process in Process.GetProcessesByName("AiEducationalBook"))
            {
                try
                {
                    var processPath = process.MainModule?.FileName;
                    if (string.IsNullOrWhiteSpace(processPath))
                        return $"SKIPPED because a running AIEB process could not be identified.";
                    if (NormalizeDirectory(Path.GetDirectoryName(processPath)!)
                        .Equals(duplicateRoot, StringComparison.OrdinalIgnoreCase))
                        return $"SKIPPED running duplicate installation: {registryKeyName}.";
                }
                catch
                {
                    return "SKIPPED because a running AIEB process could not be safely identified.";
                }
                finally { process.Dispose(); }
            }

            var exePath = Path.Combine(duplicateRoot, "AiEducationalBook.exe");
            var receiptPath = Path.Combine(duplicateRoot, "install-receipt.txt");
            var dllPath = Path.Combine(duplicateRoot, "readest_thumbnail.dll");
            if (!IsRegularFile(exePath) || !IsRegularFile(receiptPath))
                return $"SKIPPED installation without a verifiable AIEB receipt: {registryKeyName}.";

            var receipt = File.ReadAllLines(receiptPath);
            if (!receipt.Any(line => line.Trim().Equals($"App: {AiebDisplayName}", StringComparison.Ordinal)))
                return $"SKIPPED installation with an unrecognized receipt: {registryKeyName}.";

            var sizeText = receipt.FirstOrDefault(line => line.StartsWith("SizeBytes:", StringComparison.Ordinal))?
                .Split(':', 2).Last().Trim();
            var hashText = receipt.FirstOrDefault(line => line.StartsWith("SHA-256:", StringComparison.Ordinal))?
                .Split(':', 2).Last().Trim();
            var exeInfo = new FileInfo(exePath);
            if (!long.TryParse(sizeText, out var recordedSize) || exeInfo.Length < MinimumAppBytes ||
                exeInfo.Length != recordedSize || string.IsNullOrWhiteSpace(hashText) ||
                hashText.Length != 64 || hashText.Any(character => !Uri.IsHexDigit(character)) ||
                !ComputeSha256(exePath).Equals(hashText, StringComparison.OrdinalIgnoreCase))
                return $"SKIPPED installation whose executable does not match its receipt: {registryKeyName}.";

            string? uninstallerValue;
            using (var uninstallRegistry = Registry.CurrentUser.OpenSubKey(UninstallRegistryPath))
            using (var duplicateEntry = uninstallRegistry?.OpenSubKey(registryKeyName))
                uninstallerValue = duplicateEntry?.GetValue("UninstallString") as string;
            var uninstallerPath = ParseExecutablePath(uninstallerValue);
            if (string.IsNullOrWhiteSpace(uninstallerPath))
                return $"SKIPPED installation without a recognizable uninstaller: {registryKeyName}.";
            uninstallerPath = Path.GetFullPath(Environment.ExpandEnvironmentVariables(uninstallerPath));
            if (!Path.GetDirectoryName(uninstallerPath)!.Equals(duplicateRoot, StringComparison.OrdinalIgnoreCase) ||
                !Path.GetFileName(uninstallerPath).Equals("uninstall.exe", StringComparison.OrdinalIgnoreCase) ||
                !IsRegularFile(uninstallerPath))
                return $"SKIPPED installation whose uninstaller is outside its managed folder: {registryKeyName}.";

            var filesToRemove = new List<string> { exePath };
            if (File.Exists(dllPath))
            {
                if (!IsRegularFile(dllPath))
                    return $"SKIPPED installation with a linked app file: {registryKeyName}.";
                filesToRemove.Add(dllPath);
            }
            filesToRemove.Add(receiptPath);
            filesToRemove.Add(uninstallerPath);

            stageRoot = Path.Combine(duplicateRoot, ".aieb-update-cleanup-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(stageRoot);
            foreach (var source in filesToRemove)
            {
                var staged = Path.Combine(stageRoot, Path.GetFileName(source));
                File.Move(source, staged);
                moved.Add((source, staged));
            }

            uninstallRoot.DeleteSubKeyTree(registryKeyName, throwOnMissingSubKey: false);
            registryEntryRemoved = true;
            foreach (var item in moved) File.Delete(item.Staged);
            Directory.Delete(stageRoot, recursive: false);
            stageRoot = null;

            try { Directory.Delete(duplicateRoot, recursive: false); } catch { }
            return $"Removed verified old AIEB program files from {duplicateRoot}; preserved UserData, recovery, and all unknown files.";
        }
        catch (Exception error)
        {
            if (!registryEntryRemoved)
            {
                foreach (var item in moved.AsEnumerable().Reverse())
                {
                    try { if (File.Exists(item.Staged) && !File.Exists(item.Original)) File.Move(item.Staged, item.Original); }
                    catch { }
                }
                if (stageRoot is not null)
                {
                    try { if (Directory.Exists(stageRoot) && !Directory.EnumerateFileSystemEntries(stageRoot).Any()) Directory.Delete(stageRoot); }
                    catch { }
                }
            }
            return $"FAILED or incomplete duplicate cleanup for {registryKeyName}; user data was not targeted ({error.GetType().Name}).";
        }
    }

    private static bool HasReparsePointInPath(string path, string boundary)
    {
        try
        {
            var normalizedPath = NormalizeDirectory(path);
            var normalizedBoundary = NormalizeDirectory(boundary);
            var current = new DirectoryInfo(normalizedPath);
            while (current is not null)
            {
                if ((current.Attributes & FileAttributes.ReparsePoint) != 0) return true;
                var currentPath = NormalizeDirectory(current.FullName);
                if (currentPath.Equals(normalizedBoundary, StringComparison.OrdinalIgnoreCase)) return false;
                if (!currentPath.StartsWith(normalizedBoundary + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    return true;
                current = current.Parent;
            }
        }
        catch { return true; }
        return true;
    }

    private static bool IsRegularFile(string path)
    {
        try { return File.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) == 0; }
        catch { return false; }
    }

    private static string? ParseExecutablePath(string? command)
    {
        if (string.IsNullOrWhiteSpace(command)) return null;
        command = Environment.ExpandEnvironmentVariables(command.Trim());
        if (command.StartsWith('"'))
        {
            var closingQuote = command.IndexOf('"', 1);
            return closingQuote > 1 ? command[1..closingQuote] : null;
        }

        var executableEnd = command.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
        return executableEnd >= 0 ? command[..(executableEnd + 4)].Trim() : null;
    }

    private static string NormalizeDirectory(string path)
    {
        var normalized = Path.GetFullPath(path.Trim().Trim('"'));
        return Path.TrimEndingDirectorySeparator(normalized);
    }

    private static string ComputeSha256(string path)
    {
        using var stream = File.OpenRead(path);
        return Convert.ToHexString(SHA256.HashData(stream));
    }

    private static void AppendMaintenanceLog(string installRoot, string message)
    {
        try
        {
            Directory.CreateDirectory(installRoot);
            File.AppendAllText(
                Path.Combine(installRoot, "update-maintenance.log"),
                $"[{DateTimeOffset.Now:O}] {message}{Environment.NewLine}");
        }
        catch { }
    }

    private static bool TryRestoreLatestVerifiedRollback(string installedExe, string installRoot)
    {
        const long MinimumAppBytes = 75L * 1024 * 1024;
        var rollbackRoot = Path.Combine(installRoot, "recovery", "install-rollback");
        if (!Directory.Exists(rollbackRoot)) return false;

        foreach (var backup in Directory.GetFiles(rollbackRoot, "AiEducationalBook-*.exe")
                     .Where(path => System.Text.RegularExpressions.Regex.IsMatch(
                         Path.GetFileName(path),
                         @"^AiEducationalBook-[0-9]{8}-[0-9]{6,9}\.exe$",
                         System.Text.RegularExpressions.RegexOptions.IgnoreCase))
                     .OrderByDescending(path => Path.GetFileName(path), StringComparer.OrdinalIgnoreCase))
        {
            try
            {
                var info = new FileInfo(backup);
                var sidecar = backup + ".sha256";
                if (info.Length < MinimumAppBytes || !File.Exists(sidecar)) continue;

                var expected = File.ReadAllText(sidecar).Trim();
                if (expected.Length != 64 || expected.Any(ch => !Uri.IsHexDigit(ch))) continue;
                string HashFile(string path)
                {
                    using var stream = File.OpenRead(path);
                    return Convert.ToHexString(SHA256.HashData(stream));
                }

                var backupHash = HashFile(backup);
                if (!backupHash.Equals(expected, StringComparison.OrdinalIgnoreCase)) continue;

                var stagedRestore = installedExe + ".restore-" + Guid.NewGuid().ToString("N");
                try
                {
                    File.Copy(backup, stagedRestore, overwrite: false);
                    if (!HashFile(stagedRestore).Equals(backupHash, StringComparison.OrdinalIgnoreCase))
                        continue;
                    File.Move(stagedRestore, installedExe, overwrite: true);
                    if (HashFile(installedExe).Equals(backupHash, StringComparison.OrdinalIgnoreCase))
                        return true;
                }
                finally
                {
                    try { if (File.Exists(stagedRestore)) File.Delete(stagedRestore); } catch { }
                }
            }
            catch
            {
                // Try the next verified backup without deleting or modifying it.
            }
        }
        return false;
    }

    private static string? GetArgumentValue(string[] args, string key)
    {
        for (var index = 0; index + 1 < args.Length; index++)
        {
            if (args[index].Equals(key, StringComparison.OrdinalIgnoreCase))
                return args[index + 1];
        }
        return null;
    }

    private static void ScheduleUpdateStageCleanup()
    {
        try
        {
            var processPath = Environment.ProcessPath;
            if (string.IsNullOrWhiteSpace(processPath)) return;
            var stageRoot = Path.GetDirectoryName(processPath);
            if (string.IsNullOrWhiteSpace(stageRoot) ||
                !Path.GetFileName(stageRoot).StartsWith("AiebInAppUpdate-", StringComparison.OrdinalIgnoreCase))
                return;

            var scriptPath = Path.Combine(Path.GetTempPath(), $"AiebUpdateCleanup-{Guid.NewGuid():N}.ps1");
            var escapedRoot = stageRoot.Replace("'", "''");
            var escapedScript = scriptPath.Replace("'", "''");
            var script = $@"try {{ Wait-Process -Id {Environment.ProcessId} -ErrorAction SilentlyContinue }} catch {{}}
Start-Sleep -Milliseconds 300
Remove-Item -LiteralPath '{escapedRoot}' -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath '{escapedScript}' -Force -ErrorAction SilentlyContinue
";
            File.WriteAllText(scriptPath, script, System.Text.Encoding.UTF8);

            var cleanup = new ProcessStartInfo
            {
                FileName = "powershell.exe",
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            cleanup.ArgumentList.Add("-NoProfile");
            cleanup.ArgumentList.Add("-NonInteractive");
            cleanup.ArgumentList.Add("-ExecutionPolicy");
            cleanup.ArgumentList.Add("Bypass");
            cleanup.ArgumentList.Add("-File");
            cleanup.ArgumentList.Add(scriptPath);
            Process.Start(cleanup);
        }
        catch
        {
            // Staging data is isolated under a uniquely named temporary directory.
        }
    }

    private static void ValidateEmbeddedPayload()
    {
        using var payload = Assembly.GetExecutingAssembly().GetManifestResourceStream(PayloadResource)
            ?? throw new InvalidDataException("설치 파일에 앱 구성요소가 없습니다.");

        var expectedHash = Assembly.GetExecutingAssembly()
            .GetCustomAttributes<AssemblyMetadataAttribute>()
            .FirstOrDefault(attribute => attribute.Key == "PayloadSha256")?.Value;
        if (string.IsNullOrWhiteSpace(expectedHash) || expectedHash.Length != 64)
            throw new InvalidDataException("설치 파일의 패키지 검증 정보가 없습니다.");

        var actualHash = Convert.ToHexString(SHA256.HashData(payload));
        if (!actualHash.Equals(expectedHash, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("설치 파일의 구성요소 검증에 실패했습니다.");

        payload.Position = 0;
        using var archive = new ZipArchive(payload, ZipArchiveMode.Read);
        var entries = archive.Entries.ToDictionary(
            entry => entry.FullName.Replace('\\', '/'),
            StringComparer.OrdinalIgnoreCase);

        foreach (var entry in archive.Entries)
        {
            var name = entry.FullName.Replace('\\', '/');
            if (name.StartsWith('/') || Path.IsPathRooted(name) ||
                name.Split('/').Any(part => part is "." or ".."))
                throw new InvalidDataException("설치 패키지에 안전하지 않은 경로가 있습니다.");
        }

        var required = new[]
        {
            "AiEducationalBook.exe",
            "Install-Windows.ps1",
            "Uninstall-Windows.ps1",
            "scripts/windows-release-lifecycle.psm1",
            "SBOM.spdx.json",
            "LICENSE-MIT.txt",
            "LICENSE-AGPL-3.0.txt",
            "THIRD-PARTY-NOTICES.md",
            "SHA256.txt",
            "BUILD-PROVENANCE.txt"
        };
        foreach (var name in required)
            if (!entries.ContainsKey(name))
                throw new InvalidDataException($"설치 패키지에서 필요한 파일을 찾지 못했습니다: {name}");

        if (entries["AiEducationalBook.exe"].Length < MinimumAppBytes)
            throw new InvalidDataException("앱 실행 파일에 내장된 화면 데이터가 부족합니다.");
    }

    private sealed class InstallerForm : Form
    {
        private readonly Label _status = new()
        {
            AutoSize = false,
            Dock = DockStyle.Fill,
            TextAlign = System.Drawing.ContentAlignment.MiddleLeft,
            Text = "AI Educational Book을 이 PC에 설치합니다. 설치 중에는 열린 AIEB 창을 자동으로 닫지 않습니다."
        };
        private readonly ProgressBar _progress = new()
        {
            Dock = DockStyle.Top,
            Height = 18,
            Style = ProgressBarStyle.Marquee,
            MarqueeAnimationSpeed = 0
        };
        private readonly Button _primary = new()
        {
            Text = "설치",
            AutoSize = true,
            MinimumSize = new System.Drawing.Size(120, 38)
        };
        private readonly Button _cancel = new()
        {
            Text = "취소",
            AutoSize = true,
            MinimumSize = new System.Drawing.Size(100, 38)
        };
        private string? _installedExecutable;
        private bool _installing;

        public InstallerForm()
        {
            Text = "AI Educational Book 설치";
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = true;
            ClientSize = new System.Drawing.Size(540, 190);
            Font = new System.Drawing.Font("Segoe UI", 10F);

            var heading = new Label
            {
                Dock = DockStyle.Top,
                Height = 42,
                Text = "AI Educational Book",
                Font = new System.Drawing.Font("Segoe UI", 16F, System.Drawing.FontStyle.Bold),
                TextAlign = System.Drawing.ContentAlignment.MiddleLeft
            };
            var footer = new FlowLayoutPanel
            {
                Dock = DockStyle.Bottom,
                Height = 58,
                FlowDirection = FlowDirection.RightToLeft,
                Padding = new Padding(0, 8, 0, 0)
            };
            footer.Controls.Add(_primary);
            footer.Controls.Add(_cancel);

            var content = new Panel { Dock = DockStyle.Fill, Padding = new Padding(0, 6, 0, 12) };
            content.Controls.Add(_status);
            content.Controls.Add(_progress);

            Controls.Add(content);
            Controls.Add(footer);
            Controls.Add(heading);

            _primary.Click += async (_, _) => await OnPrimaryClickAsync();
            _cancel.Click += (_, _) => Close();
            FormClosing += (_, eventArgs) =>
            {
                if (_installing) eventArgs.Cancel = true;
            };
        }

        private async Task OnPrimaryClickAsync()
        {
            if (_installing) return;
            if (_installedExecutable is not null)
            {
                try
                {
                    Process.Start(new ProcessStartInfo(_installedExecutable) { UseShellExecute = true });
                    Close();
                }
                catch (Exception error)
                {
                    MessageBox.Show(this, error.Message, "앱을 열지 못했습니다.", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                return;
            }

            _installing = true;
            _primary.Enabled = false;
            _cancel.Enabled = false;
            _status.Text = "설치 파일을 확인하고 AIEB를 설치하고 있습니다.";
            _progress.MarqueeAnimationSpeed = 24;

            string? stage = null;
            try
            {
                stage = ExtractPayload();
                var script = Path.Combine(stage, "Install-Windows.ps1");
                using var process = new Process
                {
                    StartInfo = new ProcessStartInfo
                    {
                        FileName = "powershell.exe",
                        WorkingDirectory = stage,
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        RedirectStandardOutput = true,
                        RedirectStandardError = true
                    }
                };
                process.StartInfo.ArgumentList.Add("-NoProfile");
                process.StartInfo.ArgumentList.Add("-ExecutionPolicy");
                process.StartInfo.ArgumentList.Add("Bypass");
                process.StartInfo.ArgumentList.Add("-File");
                process.StartInfo.ArgumentList.Add(script);

                if (!process.Start())
                    throw new InvalidOperationException("Windows 설치 프로그램을 시작하지 못했습니다.");

                var outputTask = process.StandardOutput.ReadToEndAsync();
                var errorTask = process.StandardError.ReadToEndAsync();
                using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(10));
                try { await process.WaitForExitAsync(timeout.Token); }
                catch (OperationCanceledException)
                {
                    try { process.Kill(entireProcessTree: true); } catch { }
                    throw new TimeoutException("설치가 10분 안에 끝나지 않아 중지했습니다.");
                }

                var output = await outputTask;
                var errorOutput = await errorTask;
                if (process.ExitCode != 0)
                {
                    var details = string.Join("\n", new[] { errorOutput, output }.Where(value => !string.IsNullOrWhiteSpace(value)));
                    if (details.Length > 3500) details = details[^3500..];
                    throw new InvalidOperationException(
                        string.IsNullOrWhiteSpace(details) ? $"설치가 종료 코드 {process.ExitCode}로 실패했습니다." : details);
                }

                _installedExecutable = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "AI Educational Book",
                    "AiEducationalBook.exe");
                _status.Text = "설치가 완료되었습니다. 아래 버튼으로 AIEB를 실행할 수 있습니다.";
                _primary.Text = "앱 실행";
                _primary.Enabled = true;
                _cancel.Text = "닫기";
                _cancel.Enabled = true;
            }
            catch (Exception error)
            {
                MessageBox.Show(this, error.Message, "설치하지 못했습니다.", MessageBoxButtons.OK, MessageBoxIcon.Error);
                _status.Text = "설치가 완료되지 않았습니다. 열린 AIEB 창이 있으면 닫은 뒤 다시 실행해 주세요.";
                _primary.Text = "다시 시도";
                _primary.Enabled = true;
                _cancel.Text = "닫기";
                _cancel.Enabled = true;
            }
            finally
            {
                if (!string.IsNullOrWhiteSpace(stage))
                {
                    try { Directory.Delete(stage, recursive: true); } catch { }
                }
                _installing = false;
                _progress.MarqueeAnimationSpeed = 0;
            }
        }
    }

    private static string ExtractPayload()
    {
        var root = Path.Combine(Path.GetTempPath(), $"AiebSetup-{Guid.NewGuid():N}");
        Directory.CreateDirectory(root);
        try
        {
            using var payload = Assembly.GetExecutingAssembly().GetManifestResourceStream(PayloadResource)
                ?? throw new InvalidDataException("설치 파일에 앱 구성요소가 없습니다.");
            using var archive = new ZipArchive(payload, ZipArchiveMode.Read);
            var rootWithSeparator = Path.GetFullPath(root) + Path.DirectorySeparatorChar;

            foreach (var entry in archive.Entries)
            {
                var relative = entry.FullName.Replace('\\', '/');
                if (relative.StartsWith('/') || Path.IsPathRooted(relative) ||
                    relative.Split('/').Any(part => part is "." or ".."))
                    throw new InvalidDataException("설치 패키지에 안전하지 않은 경로가 있습니다.");

                var destination = Path.GetFullPath(Path.Combine(root, relative.Replace('/', Path.DirectorySeparatorChar)));
                if (!destination.StartsWith(rootWithSeparator, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("설치 패키지 경로가 임시 폴더 밖을 가리킵니다.");

                if (relative.EndsWith('/'))
                {
                    Directory.CreateDirectory(destination);
                    continue;
                }

                var parent = Path.GetDirectoryName(destination)
                    ?? throw new InvalidDataException("설치 파일 경로가 올바르지 않습니다.");
                Directory.CreateDirectory(parent);
                entry.ExtractToFile(destination, overwrite: false);
            }

            return root;
        }
        catch
        {
            try { Directory.Delete(root, recursive: true); } catch { }
            throw;
        }
    }
}








