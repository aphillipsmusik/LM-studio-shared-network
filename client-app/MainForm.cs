using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace LMStudioCloudDrive;

// ── Win32 WebDAV mapping via WNetAddConnection2 (handles all password chars) ──

[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
struct NetResource
{
    public int dwScope, dwType, dwDisplayType, dwUsage;
    public string? lpLocalName, lpRemoteName, lpComment, lpProvider;
}

static class Mpr
{
    const string DLL = "mpr.dll";

    [DllImport(DLL, CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern int WNetAddConnection2(
        ref NetResource netResource, string? password, string? username, int flags);

    [DllImport(DLL, CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern int WNetCancelConnection2(string name, int flags, bool force);

    public const int RESOURCETYPE_DISK      = 0x1;
    public const int CONNECT_UPDATE_PROFILE = 0x1;   // persistent across reboots
}

// ── Main window ───────────────────────────────────────────────────────────────

public class MainForm : Form
{
    // Controls
    private readonly TextBox   txtServerUrl;
    private readonly TextBox   txtDriveLetter;
    private readonly TextBox   txtUsername;
    private readonly TextBox   txtPassword;
    private readonly CheckBox  chkRemember;
    private readonly CheckBox  chkLinkLMStudio;
    private readonly Button    btnConnect;
    private readonly Button    btnDisconnect;
    private readonly Label     lblStatus;
    private readonly LinkLabel lnkCertHelp;

    private readonly string ConfigPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "LMStudioCloudDrive", "config.json");

    // ── Constructor / layout ─────────────────────────────────────────────────

    public MainForm()
    {
        Text            = "LM Studio Cloud Drive";
        Size            = new Size(480, 420);
        MinimumSize     = new Size(480, 420);
        MaximizeBox     = false;
        StartPosition   = FormStartPosition.CenterScreen;
        Font            = new Font("Segoe UI", 9.5f);
        BackColor       = Color.FromArgb(245, 245, 245);
        FormBorderStyle = FormBorderStyle.FixedDialog;

        const int lx  = 22;    // label x
        const int ix  = 145;   // input x
        const int iw  = 295;   // input width
        const int rh  = 32;    // row height
        int y = 22;

        // ── Server URL ───────────────────────────────────────────────────────
        AddLabel("Server URL:", lx, y + 3);
        txtServerUrl = AddTextBox(ix, y, iw, "https://my-server.com:8443");
        y += rh;

        // ── Drive letter ─────────────────────────────────────────────────────
        AddLabel("Drive Letter:", lx, y + 3);
        txtDriveLetter = AddTextBox(ix, y, 38, "L");
        txtDriveLetter.MaxLength        = 1;
        txtDriveLetter.CharacterCasing  = CharacterCasing.Upper;
        AddLabel("  (A–Z, default L)", ix + 45, y + 3, Color.Gray);
        y += rh;

        // ── Username ─────────────────────────────────────────────────────────
        AddLabel("Username:", lx, y + 3);
        txtUsername = AddTextBox(ix, y, iw, "");
        y += rh;

        // ── Password ─────────────────────────────────────────────────────────
        AddLabel("Password:", lx, y + 3);
        txtPassword = AddTextBox(ix, y, iw, "");
        txtPassword.UseSystemPasswordChar = true;
        y += rh + 4;

        // ── Remember credentials ─────────────────────────────────────────────
        chkRemember = new CheckBox
        {
            Text     = "Save credentials (stored in AppData, not in Windows Credential Manager)",
            Location = new Point(ix, y),
            AutoSize = true,
            Font     = new Font("Segoe UI", 8.5f),
            ForeColor = Color.DimGray,
        };
        Controls.Add(chkRemember);
        y += 24;

        // ── LM Studio auto-link ──────────────────────────────────────────────
        chkLinkLMStudio = new CheckBox
        {
            Text     = "Auto-link LM Studio models folder to this drive (recommended)",
            Location = new Point(ix, y),
            AutoSize = true,
            Checked  = true,
        };
        Controls.Add(chkLinkLMStudio);
        y += 28;

        // ── Cert help link ────────────────────────────────────────────────────
        lnkCertHelp = new LinkLabel
        {
            Text      = "Using a self-signed certificate? Click here to trust it.",
            Location  = new Point(ix, y),
            AutoSize  = true,
            Font      = new Font("Segoe UI", 8.5f),
        };
        lnkCertHelp.LinkClicked += LnkCertHelp_Click;
        Controls.Add(lnkCertHelp);
        y += 28;

        // ── Buttons ──────────────────────────────────────────────────────────
        btnConnect = new Button
        {
            Text      = "Connect",
            Location  = new Point(ix, y),
            Size      = new Size(110, 34),
            BackColor = Color.FromArgb(0, 120, 212),
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat,
            Font      = new Font("Segoe UI", 9.5f, FontStyle.Bold),
        };
        btnConnect.FlatAppearance.BorderSize = 0;
        btnConnect.Click += BtnConnect_Click;
        Controls.Add(btnConnect);

        btnDisconnect = new Button
        {
            Text     = "Disconnect",
            Location = new Point(ix + 120, y),
            Size     = new Size(110, 34),
            Enabled  = false,
        };
        btnDisconnect.Click += BtnDisconnect_Click;
        Controls.Add(btnDisconnect);
        y += 46;

        // ── Status ────────────────────────────────────────────────────────────
        AddLabel("Status:", lx, y + 2);
        lblStatus = AddLabel("Not connected", ix, y + 2, Color.Gray);
        y += 28;

        // ── Separator + version ───────────────────────────────────────────────
        var sep = new Label
        {
            BorderStyle = BorderStyle.Fixed3D,
            Location    = new Point(0, y + 8),
            Size        = new Size(ClientSize.Width, 2),
        };
        Controls.Add(sep);

        var lblVer = new Label
        {
            Text      = "LM Studio Cloud Drive  •  github.com/aphillipsmusik/LM-studio-shared-network",
            Location  = new Point(lx, y + 18),
            AutoSize  = true,
            Font      = new Font("Segoe UI", 7.5f),
            ForeColor = Color.Gray,
        };
        Controls.Add(lblVer);

        // ── Load saved config ─────────────────────────────────────────────────
        LoadConfig();
        CheckIfAlreadyMapped();
    }

    // ── UI helpers ────────────────────────────────────────────────────────────

    private Label AddLabel(string text, int x, int y, Color? color = null)
    {
        var lbl = new Label
        {
            Text      = text,
            Location  = new Point(x, y),
            AutoSize  = true,
            ForeColor = color ?? Color.Black,
        };
        Controls.Add(lbl);
        return lbl;
    }

    private TextBox AddTextBox(int x, int y, int width, string placeholder)
    {
        var tb = new TextBox
        {
            Location         = new Point(x, y),
            Width            = width,
            PlaceholderText  = placeholder,
        };
        Controls.Add(tb);
        return tb;
    }

    // ── Connect ───────────────────────────────────────────────────────────────

    private async void BtnConnect_Click(object? sender, EventArgs e)
    {
        string serverUrl   = txtServerUrl.Text.Trim().TrimEnd('/');
        string driveLetter = txtDriveLetter.Text.Trim().ToUpper();
        string username    = txtUsername.Text.Trim();
        string password    = txtPassword.Text;

        if (string.IsNullOrEmpty(serverUrl) || string.IsNullOrEmpty(driveLetter) ||
            string.IsNullOrEmpty(username)  || string.IsNullOrEmpty(password))
        {
            MessageBox.Show("Please fill in all fields.", "Validation",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        if (!Uri.TryCreate(serverUrl, UriKind.Absolute, out _))
        {
            MessageBox.Show("Server URL is not valid. Example: https://my-server.com:8443",
                "Validation", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        SetStatus("Connecting…", Color.DarkOrange);
        btnConnect.Enabled    = false;
        btnDisconnect.Enabled = false;

        bool linkLMStudio = chkLinkLMStudio.Checked;

        string? error = await Task.Run(() =>
        {
            try
            {
                EnsureWebClientService();
                string uncPath = BuildUncPath(serverUrl);
                MapDrive(driveLetter, uncPath, username, password);
                RaiseFileSizeLimit();
                if (linkLMStudio) LinkLMStudio(driveLetter);
                return null;
            }
            catch (Exception ex)
            {
                return ex.Message;
            }
        });

        if (error is null)
        {
            SetStatus($"Connected — drive {driveLetter}: mapped", Color.Green);
            btnDisconnect.Enabled = true;
            if (chkRemember.Checked) SaveConfig(serverUrl, driveLetter, username);
        }
        else
        {
            SetStatus("Connection failed", Color.Crimson);
            string hint = error.Contains("53")  ? "\n\nHint: Server unreachable — check the URL and firewall." :
                          error.Contains("1326") ? "\n\nHint: Wrong username or password." :
                          error.Contains("67")   ? "\n\nHint: The WebDAV server returned an error. Check it is running." :
                          "";
            MessageBox.Show($"Connection failed:\n\n{error}{hint}",
                "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            btnConnect.Enabled = true;
        }
    }

    // ── Disconnect ────────────────────────────────────────────────────────────

    private void BtnDisconnect_Click(object? sender, EventArgs e)
    {
        string driveLetter = txtDriveLetter.Text.Trim().ToUpper();
        int result = Mpr.WNetCancelConnection2($"{driveLetter}:", 1, true);
        if (result == 0 || result == 2250 /* not connected */)
        {
            SetStatus("Disconnected", Color.Gray);
            btnDisconnect.Enabled = false;
            btnConnect.Enabled    = true;
        }
        else
        {
            MessageBox.Show($"Disconnect failed (error {result}).\nTry: net use {driveLetter}: /delete",
                "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    // ── Self-signed cert helper ───────────────────────────────────────────────

    private void LnkCertHelp_Click(object? sender, LinkLabelLinkClickedEventArgs e)
    {
        using var ofd = new OpenFileDialog
        {
            Title  = "Select the server's certificate file (cert.pem or .crt)",
            Filter = "Certificate files (*.pem;*.crt;*.cer)|*.pem;*.crt;*.cer|All files (*.*)|*.*",
        };
        if (ofd.ShowDialog() != DialogResult.OK) return;

        try
        {
            // Import into Trusted Root CA store for Local Machine
            RunCmd("certutil.exe", $"-addstore Root \"{ofd.FileName}\"");
            MessageBox.Show("Certificate imported into Trusted Root CA store.\nTry connecting again.",
                "Certificate Trusted", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
        catch (Exception ex)
        {
            MessageBox.Show($"Could not import certificate:\n{ex.Message}\n\nTry running as Administrator.",
                "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    // ── Core WebDAV helpers ───────────────────────────────────────────────────

    /// <summary>
    /// Converts  https://host:8443  →  \\host@8443@SSL\DavWWWRoot
    /// </summary>
    static string BuildUncPath(string serverUrl)
    {
        var uri  = new Uri(serverUrl);
        bool ssl = uri.Scheme == "https";
        return ssl
            ? (uri.Port == 443 ? $@"\\{uri.Host}@SSL\DavWWWRoot"
                                : $@"\\{uri.Host}@{uri.Port}@SSL\DavWWWRoot")
            : (uri.Port == 80  ? $@"\\{uri.Host}\DavWWWRoot"
                                : $@"\\{uri.Host}@{uri.Port}\DavWWWRoot");
    }

    static void MapDrive(string driveLetter, string uncPath, string username, string password)
    {
        // Remove existing mapping first (ignore error if none)
        Mpr.WNetCancelConnection2($"{driveLetter}:", 1, true);

        var res = new NetResource
        {
            dwType       = Mpr.RESOURCETYPE_DISK,
            lpLocalName  = $"{driveLetter}:",
            lpRemoteName = uncPath,
        };

        int rc = Mpr.WNetAddConnection2(ref res, password, username, Mpr.CONNECT_UPDATE_PROFILE);
        if (rc != 0)
            throw new System.ComponentModel.Win32Exception(rc,
                $"WNetAddConnection2 failed (error {rc}) mapping {uncPath}");
    }

    static void EnsureWebClientService()
    {
        // Start WebClient service (required for WebDAV) — silently ignore if no admin rights
        try { RunCmd("sc.exe", "start WebClient"); } catch { }
        System.Threading.Thread.Sleep(1500);
    }

    static void RaiseFileSizeLimit()
    {
        // Raise Windows WebDAV per-file limit from 50 MB → 4 GB
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(
                @"SYSTEM\CurrentControlSet\Services\WebClient\Parameters", writable: true);
            key?.SetValue("FileSizeLimitInBytes", unchecked((int)0xFFFF_FFFF), RegistryValueKind.DWord);
        }
        catch { /* silently skip without admin */ }
    }

    static void LinkLMStudio(string driveLetter)
    {
        string cloudModels = $@"{driveLetter}:\models";
        string localModels = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            ".cache", "lm-studio", "models");

        Directory.CreateDirectory(cloudModels);

        if (Directory.Exists(localModels))
        {
            var dir = new DirectoryInfo(localModels);
            if (dir.Attributes.HasFlag(FileAttributes.ReparsePoint))
            {
                // Already a junction — replace it
                Directory.Delete(localModels);
            }
            else
            {
                string backup = localModels + "_local_backup";
                if (!Directory.Exists(backup))
                    Directory.Move(localModels, backup);
                else
                    Directory.Delete(localModels, recursive: true);
            }
        }

        // mklink /J creates a directory junction (no admin required)
        RunCmd("cmd.exe", $@"/c mklink /J ""{localModels}"" ""{cloudModels}""");
    }

    static void RunCmd(string exe, string args)
    {
        var psi = new ProcessStartInfo(exe, args)
        {
            UseShellExecute        = false,
            CreateNoWindow         = true,
            RedirectStandardOutput = true,
            RedirectStandardError  = true,
        };
        using var p = Process.Start(psi) ?? throw new Exception($"Could not start {exe}");
        string stderr = p.StandardError.ReadToEnd();
        p.WaitForExit();
        if (p.ExitCode != 0 && !string.IsNullOrWhiteSpace(stderr))
            throw new Exception(stderr.Trim());
    }

    // ── Status helper ─────────────────────────────────────────────────────────

    void SetStatus(string text, Color color)
    {
        if (InvokeRequired) { Invoke(() => SetStatus(text, color)); return; }
        lblStatus.Text      = text;
        lblStatus.ForeColor = color;
    }

    void CheckIfAlreadyMapped()
    {
        string dl = txtDriveLetter.Text.Trim().ToUpper();
        if (!string.IsNullOrEmpty(dl) && Directory.Exists($@"{dl}:\"))
        {
            SetStatus($"Already connected — drive {dl}: is mapped", Color.Green);
            btnDisconnect.Enabled = true;
            btnConnect.Enabled    = false;
        }
    }

    // ── Config persistence ────────────────────────────────────────────────────

    void SaveConfig(string serverUrl, string driveLetter, string username)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(ConfigPath)!);
        var obj = new { serverUrl, driveLetter, username };
        File.WriteAllText(ConfigPath, JsonSerializer.Serialize(obj,
            new JsonSerializerOptions { WriteIndented = true }));
    }

    void LoadConfig()
    {
        if (!File.Exists(ConfigPath)) return;
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(ConfigPath));
            var r = doc.RootElement;
            if (r.TryGetProperty("serverUrl",   out var v)) txtServerUrl.Text   = v.GetString() ?? "";
            if (r.TryGetProperty("driveLetter", out var d)) txtDriveLetter.Text = d.GetString() ?? "L";
            if (r.TryGetProperty("username",    out var u)) txtUsername.Text    = u.GetString() ?? "";
            chkRemember.Checked = true;
        }
        catch { /* ignore corrupt config */ }
    }
}
