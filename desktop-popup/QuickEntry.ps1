# Office CRM quick entry popup (Windows 10/11, uses the built-in PowerShell + WPF)
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Windows.Forms, System.Drawing

$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'OfficeCrmQuickEntry', [ref]$created)
if (-not $created) { exit }

Add-Type @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
public static class CrmWindows {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  // True when a browser window showing the CRM is open and not minimized.
  public static bool OnScreen(string pattern, int[] browserIds) {
    var ids = new HashSet<int>(browserIds);
    bool found = false;
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (!ids.Contains((int)pid) || !IsWindowVisible(h) || IsIconic(h)) return true;
      var s = new StringBuilder(512); GetWindowText(h, s, 512);
      if (Regex.IsMatch(s.ToString(), pattern)) { found = true; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
'@

$titlePattern = '^Office CRM( and \d+ more pages?)?($| [-\u2013\u2014|] )'
$browsers = 'chrome', 'msedge', 'firefox', 'brave', 'opera'
$configDir = Join-Path $env:APPDATA 'OfficeCRM-QuickEntry'
$configFile = Join-Path $configDir 'config.json'

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="Quick entry" Width="368" SizeToContent="Height" WindowStyle="None" ResizeMode="CanMinimize"
        AllowsTransparency="True" Background="Transparent" Topmost="True" ShowActivated="False"
        FontFamily="Segoe UI" FontSize="13" TextOptions.TextFormattingMode="Display">
  <Window.Resources>
    <Style x:Key="Lbl" TargetType="TextBlock">
      <Setter Property="Foreground" Value="#5B6272"/><Setter Property="Margin" Value="0,9,0,4"/>
    </Style>
    <Style x:Key="Field" TargetType="Control">
      <Setter Property="Height" Value="34"/><Setter Property="Padding" Value="8,0"/>
      <Setter Property="VerticalContentAlignment" Value="Center"/>
      <Setter Property="Foreground" Value="#1F2430"/><Setter Property="Background" Value="White"/>
      <Setter Property="BorderBrush" Value="#D5D9E3"/><Setter Property="BorderThickness" Value="1"/>
    </Style>
    <Style x:Key="Box" TargetType="TextBox" BasedOn="{StaticResource Field}"/>
    <Style x:Key="Pass" TargetType="PasswordBox" BasedOn="{StaticResource Field}"/>
    <Style x:Key="Btn" TargetType="Button">
      <Setter Property="Height" Value="36"/><Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Background" Value="#4C62CF"/><Setter Property="Foreground" Value="White"/>
      <Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="Template"><Setter.Value>
        <ControlTemplate TargetType="Button">
          <Border x:Name="b" Background="{TemplateBinding Background}" CornerRadius="7" BorderThickness="2" BorderBrush="Transparent">
            <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
          </Border>
          <ControlTemplate.Triggers>
            <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="b" Property="Opacity" Value="0.88"/></Trigger>
            <Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="b" Property="BorderBrush" Value="#1F2430"/></Trigger>
          </ControlTemplate.Triggers>
        </ControlTemplate>
      </Setter.Value></Setter>
    </Style>
    <Style x:Key="Tab" TargetType="RadioButton">
      <Setter Property="Cursor" Value="Hand"/><Setter Property="Foreground" Value="#5B6272"/>
      <Setter Property="Template"><Setter.Value>
        <ControlTemplate TargetType="RadioButton">
          <Border x:Name="b" Padding="0,8" BorderThickness="0,0,0,2" BorderBrush="#E6E8EF" Background="Transparent">
            <ContentPresenter HorizontalAlignment="Center"/>
          </Border>
          <ControlTemplate.Triggers>
            <Trigger Property="IsChecked" Value="True">
              <Setter TargetName="b" Property="BorderBrush" Value="#4C62CF"/>
              <Setter Property="Foreground" Value="#4C62CF"/><Setter Property="FontWeight" Value="SemiBold"/>
            </Trigger>
            <Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="b" Property="Background" Value="#EEF1FC"/></Trigger>
          </ControlTemplate.Triggers>
        </ControlTemplate>
      </Setter.Value></Setter>
    </Style>
  </Window.Resources>
  <Border Margin="12" Background="White" CornerRadius="12" BorderBrush="#D5D9E3" BorderThickness="1">
    <Border.Effect><DropShadowEffect BlurRadius="16" ShadowDepth="3" Opacity="0.22"/></Border.Effect>
    <StackPanel Margin="18,8,18,16">
      <Grid x:Name="TitleBar" Background="Transparent" Height="32">
        <TextBlock Text="Quick entry" FontSize="15" FontWeight="SemiBold" Foreground="#1F2430" VerticalAlignment="Center"/>
        <StackPanel Orientation="Horizontal" HorizontalAlignment="Right">
          <Button x:Name="MinButton" Content="&#x2013;" ToolTip="Minimize" Style="{StaticResource Btn}" Width="30" Height="28" Background="#F1F2F6" Foreground="#1F2430" Margin="0,0,6,0"/>
          <Button x:Name="CloseButton" Content="&#x2715;" ToolTip="Close" Style="{StaticResource Btn}" Width="30" Height="28" Background="#F1F2F6" Foreground="#1F2430"/>
        </StackPanel>
      </Grid>

      <StackPanel x:Name="LoginPanel">
        <TextBlock Text="Server address" Style="{StaticResource Lbl}"/><TextBox x:Name="Server" Style="{StaticResource Box}"/>
        <TextBlock Text="Email" Style="{StaticResource Lbl}"/><TextBox x:Name="Email" Style="{StaticResource Box}"/>
        <TextBlock Text="Password" Style="{StaticResource Lbl}"/><PasswordBox x:Name="LoginPassword" Style="{StaticResource Pass}"/>
        <Button x:Name="SignIn" Content="Sign in" Style="{StaticResource Btn}" Margin="0,14,0,0"/>
      </StackPanel>

      <StackPanel x:Name="EntryPanel" Visibility="Collapsed">
        <Grid Margin="0,4,0,2">
          <Grid.ColumnDefinitions><ColumnDefinition/><ColumnDefinition/></Grid.ColumnDefinitions>
          <RadioButton x:Name="TabMoney" Content="Amount received" IsChecked="True" Style="{StaticResource Tab}"/>
          <RadioButton x:Name="TabApp" Grid.Column="1" Content="Application" Style="{StaticResource Tab}"/>
        </Grid>
        <TextBlock Text="Name" Style="{StaticResource Lbl}"/><TextBox x:Name="CustName" Style="{StaticResource Box}"/>
        <TextBlock Text="Mobile number" Style="{StaticResource Lbl}"/><TextBox x:Name="Mobile" Style="{StaticResource Box}"/>
        <ListBox x:Name="CustomerMatches" Visibility="Collapsed" MaxHeight="118" BorderBrush="#D5D9E3" BorderThickness="1" Padding="3" DisplayMemberPath="Display" />
        <TextBlock x:Name="SelectedCustomerHint" Foreground="#17795A" FontSize="10" TextWrapping="Wrap" Margin="0,4,0,0" Visibility="Collapsed"/>
        <StackPanel x:Name="MoneyFields">
          <TextBlock Text="Reason" Style="{StaticResource Lbl}"/><TextBox x:Name="Reason" Style="{StaticResource Box}"/>
          <TextBlock Text="Amount paid (&#x20B9;)" Style="{StaticResource Lbl}"/><TextBox x:Name="Amount" Style="{StaticResource Box}"/>
        </StackPanel>
        <StackPanel x:Name="AppFields" Visibility="Collapsed">
          <TextBlock Text="Application name" Style="{StaticResource Lbl}"/><TextBox x:Name="AppName" Style="{StaticResource Box}"/>
          <TextBlock Text="Application number" Style="{StaticResource Lbl}"/><TextBox x:Name="AppNumber" Style="{StaticResource Box}"/>
          <TextBlock Text="User ID" Style="{StaticResource Lbl}"/><TextBox x:Name="UserId" Style="{StaticResource Box}"/>
          <TextBlock Text="Password" Style="{StaticResource Lbl}"/><TextBox x:Name="AppPassword" Style="{StaticResource Box}"/>
        </StackPanel>
        <Grid Margin="0,14,0,0">
          <Grid.ColumnDefinitions><ColumnDefinition Width="2*"/><ColumnDefinition Width="10"/><ColumnDefinition/></Grid.ColumnDefinitions>
          <Button x:Name="Save" Content="Save" IsDefault="True" Style="{StaticResource Btn}"/>
          <Button x:Name="Clear" Grid.Column="2" Content="Clear" Style="{StaticResource Btn}" Background="#F1F2F6" Foreground="#1F2430"/>
        </Grid>
        <Grid Margin="0,10,0,0">
          <TextBlock x:Name="WhoAmI" Foreground="#5B6272" VerticalAlignment="Center" Margin="0,0,96,0" TextTrimming="CharacterEllipsis"/>
          <Button x:Name="Switch" Content="Switch user" HorizontalAlignment="Right" Width="90" Style="{StaticResource Btn}" Height="28" Background="#F1F2F6" Foreground="#1F2430"/>
        </Grid>
        <TextBlock x:Name="Connection" Text="● Checking server…" Foreground="#8A6D1D" FontSize="11" Margin="0,7,0,0"/>
      </StackPanel>
      <TextBlock x:Name="Status" TextWrapping="Wrap" Margin="0,8,0,0" Visibility="Collapsed"/>
    </StackPanel>
  </Border>
</Window>
'@

$window = [Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
$ui = @{}
'TitleBar MinButton CloseButton LoginPanel Server Email LoginPassword SignIn EntryPanel TabMoney TabApp CustName Mobile CustomerMatches SelectedCustomerHint MoneyFields Reason Amount AppFields AppName AppNumber UserId AppPassword Save Clear Status WhoAmI Switch Connection'.Split(' ') |
  ForEach-Object { $ui[$_] = $window.FindName($_) }

$script:server = 'http://localhost:4000'
$script:token = ''
$script:userRole = ''
$script:lastActivity = Get-Date
$script:lastSavedFingerprint = ''
$script:lastSavedAt = [DateTime]::MinValue
$script:selectedCustomerId = ''
$script:customerCache = @()

function Show-Status($message, [bool]$isError) {
  $ui.Status.Text = $message
  $ui.Status.Foreground = if ($isError) { '#B3261E' } else { '#17795A' }
  $ui.Status.Visibility = if ($message) { 'Visible' } else { 'Collapsed' }
}
function Set-SignedIn([bool]$yes) {
  $ui.LoginPanel.Visibility = if ($yes) { 'Collapsed' } else { 'Visible' }
  $ui.EntryPanel.Visibility = if ($yes) { 'Visible' } else { 'Collapsed' }
}
function Invoke-Crm($path, $body) {
  $headers = @{}
  if ($script:token) { $headers.Authorization = "Bearer $($script:token)" }
  $bytes = [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json))
  Invoke-RestMethod -Uri "$($script:server)$path" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 10
}
function Get-Crm($path) {
  $headers = @{}
  if ($script:token) { $headers.Authorization = "Bearer $($script:token)" }
  Invoke-RestMethod -Uri "$($script:server)$path" -Method Get -Headers $headers -TimeoutSec 8
}
function Hide-CustomerMatches {
  $ui.CustomerMatches.Visibility = 'Collapsed'
  $ui.SelectedCustomerHint.Visibility = 'Collapsed'
}
function Update-CustomerMatches {
  if (-not $script:token) { return }
  $nameQuery = $ui.CustName.Text.Trim()
  $mobileQuery = $ui.Mobile.Text.Trim()
  if ($nameQuery.Length -lt 2 -and $mobileQuery.Length -lt 2) { $ui.CustomerMatches.Visibility = 'Collapsed'; return }
  try {
    $found = @()
    if ($nameQuery.Length -ge 2) { $byName = Get-Crm ("/api/customers?search=" + [uri]::EscapeDataString($nameQuery)); $found += @($byName.customers) }
    if ($mobileQuery.Length -ge 2) { $byMobile = Get-Crm ("/api/customers?search=" + [uri]::EscapeDataString($mobileQuery)); $found += @($byMobile.customers) }
    $script:customerCache = @($found | Sort-Object _id -Unique | Select-Object -First 100)
    $matches = @($script:customerCache | Where-Object {
      ($_.name -and $_.name.IndexOf($ui.CustName.Text.Trim(), [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $ui.CustName.Text.Trim()) -or
      ($_.mobile -and $ui.Mobile.Text.Trim() -and (($_.mobile -replace '\D','').Contains(($ui.Mobile.Text -replace '\D',''))))
    } | Select-Object -First 7)
    $ui.CustomerMatches.ItemsSource = @($matches | ForEach-Object { [pscustomobject]@{ Id = [string]$($_._id); Name = $_.name; Code = $_.customerCode; Mobile = $_.mobile; Display = "$($_.name)  ·  $($_.customerCode)  ·  $(if ($_.mobile) {$_.mobile} else {'No mobile'})" } })
    $ui.CustomerMatches.Visibility = if ($matches.Count) { 'Visible' } else { 'Collapsed' }
  } catch { $ui.CustomerMatches.Visibility = 'Collapsed' }
}
function Get-ErrorText($record) {
  if ($record.ErrorDetails.Message) {
    try { $text = ($record.ErrorDetails.Message | ConvertFrom-Json).error; if ($text) { return $text } } catch {}
  }
  "Could not reach Office CRM at $($script:server). Check that the server is running."
}
# Shared PC: only the server address is remembered, never an email or sign-in.
function Save-Config {
  New-Item -ItemType Directory -Force -Path $configDir | Out-Null
  @{ server = $script:server; lastTab = $(if ($ui.TabApp.IsChecked) { 'application' } else { 'transaction' }) } | ConvertTo-Json | Set-Content $configFile
}
function Clear-Form {
  'CustName', 'Mobile', 'Reason', 'Amount', 'AppName', 'AppNumber', 'UserId', 'AppPassword' | ForEach-Object { $ui[$_].Text = '' }
  $script:selectedCustomerId = ''
  Hide-CustomerMatches
  Show-Status '' $false
  $ui.CustName.Focus() | Out-Null
}
function End-Session([bool]$clearForm) {
  $script:token = ''
  $script:userRole = ''
  if ($clearForm) { Clear-Form }
  $ui.Email.Text = ''
  $ui.LoginPassword.Password = ''
  $ui.WhoAmI.Text = ''
  Set-SignedIn $false
}
# Each tab clears only its own extra fields, so switching tabs never loses typing.
function Show-Tab {
  $money = [bool]$ui.TabMoney.IsChecked
  $ui.MoneyFields.Visibility = if ($money) { 'Visible' } else { 'Collapsed' }
  $ui.AppFields.Visibility = if ($money) { 'Collapsed' } else { 'Visible' }
  Show-Status '' $false
  if ($script:configLoaded) { Save-Config }
}
function Show-Popup {
  if (-not $window.IsVisible) { $window.Show() }
  if ($window.WindowState -eq 'Minimized') { $window.WindowState = 'Normal' }
  $area = [System.Windows.SystemParameters]::WorkArea
  $window.Left = $area.Right - $window.Width
  $window.Top = $area.Top
}

if (Test-Path $configFile) {
  try { $cfg = Get-Content $configFile -Raw | ConvertFrom-Json; if ($cfg.server) { $script:server = $cfg.server }; if ($cfg.lastTab -eq 'application') { $ui.TabApp.IsChecked = $true } else { $ui.TabMoney.IsChecked = $true } } catch {}
  Save-Config   # removes any sign-in saved by the earlier version
}
$script:configLoaded = $true
$ui.Server.Text = $script:server
Set-SignedIn $false
Show-Tab

$ui.TitleBar.Add_MouseLeftButtonDown({ $window.DragMove() })
$ui.MinButton.Add_Click({ $window.WindowState = 'Minimized' })
$ui.CloseButton.Add_Click({ $window.Hide() })
$ui.Switch.Add_Click({ End-Session $true; $ui.Email.Focus() | Out-Null })
$window.Add_Closing({ param($s, $e) $e.Cancel = $true; $window.Hide() })
$ui.TabMoney.Add_Checked({ Show-Tab })
$ui.TabApp.Add_Checked({ Show-Tab })
$ui.Clear.Add_Click({ Clear-Form })
$ui.CustName.Add_TextChanged({ $script:selectedCustomerId = ''; $ui.SelectedCustomerHint.Visibility = 'Collapsed'; Update-CustomerMatches })
$ui.Mobile.Add_TextChanged({ $script:selectedCustomerId = ''; $ui.SelectedCustomerHint.Visibility = 'Collapsed'; Update-CustomerMatches })
$ui.CustomerMatches.Add_SelectionChanged({
  if ($ui.CustomerMatches.SelectedItem) {
    $item = $ui.CustomerMatches.SelectedItem
    $ui.CustName.Text = [string]$item.Name
    $ui.Mobile.Text = [string]$item.Mobile
    $script:selectedCustomerId = [string]$item.Id
    $ui.SelectedCustomerHint.Text = "Linked to $($item.Code)"
    $ui.SelectedCustomerHint.Visibility = 'Visible'
    $ui.CustomerMatches.Visibility = 'Collapsed'
    $ui.CustomerMatches.SelectedItem = $null
  }
})

$ui.SignIn.Add_Click({
  $script:server = $ui.Server.Text.Trim().TrimEnd('/')
  $script:token = ''
  try {
    $result = Invoke-Crm '/api/auth/login' @{ email = $ui.Email.Text.Trim(); password = $ui.LoginPassword.Password }
    if ($result.user.mustChangePassword) { Show-Status 'Open Office CRM and change your temporary password first.' $true; return }
    $script:userRole = [string]$result.user.role
    if ($script:userRole -notin @('superadmin', 'admin', 'staff')) {
      Show-Status 'This account has an unrecognized CRM role. Ask an administrator to verify the account.' $true
      return
    }
    $script:token = $result.token
    $script:lastActivity = Get-Date
    $ui.LoginPassword.Password = ''
    $ui.WhoAmI.Text = "Signed in as $($result.user.name) ($($script:userRole))"
    Save-Config
    Set-SignedIn $true
    Show-Status '' $false
  } catch { Show-Status (Get-ErrorText $_) $true }
})
$ui.LoginPassword.Add_KeyDown({ param($s, $e) if ($e.Key -eq 'Return') { $ui.SignIn.RaiseEvent((New-Object Windows.RoutedEventArgs([Windows.Controls.Button]::ClickEvent))) } })

$ui.Save.Add_Click({
  if ($ui.EntryPanel.Visibility -ne 'Visible') { return }
  $ui.Save.IsEnabled = $false
  try {
    if ($ui.TabMoney.IsChecked) {
      $endpoint = '/api/quick/transaction'
      $payload = @{ name = $ui.CustName.Text; mobile = $ui.Mobile.Text; customerId = $script:selectedCustomerId; reason = $ui.Reason.Text; amount = $ui.Amount.Text }
    } else {
      $endpoint = '/api/quick/application'
      $payload = @{ name = $ui.CustName.Text; mobile = $ui.Mobile.Text; customerId = $script:selectedCustomerId; applicationName = $ui.AppName.Text; applicationNumber = $ui.AppNumber.Text; userId = $ui.UserId.Text; password = $ui.AppPassword.Text }
    }
    $fingerprint = [Convert]::ToBase64String([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes(($endpoint + '|' + ($payload | ConvertTo-Json -Compress)))))
    if ($fingerprint -eq $script:lastSavedFingerprint -and ((Get-Date) - $script:lastSavedAt).TotalSeconds -lt 120) {
      $choice = [System.Windows.MessageBox]::Show('The same details were just saved. Do you really want to submit them again?', 'Possible duplicate', [System.Windows.MessageBoxButton]::YesNo, [System.Windows.MessageBoxImage]::Warning)
      if ($choice -ne [System.Windows.MessageBoxResult]::Yes) { return }
    }
    # Keep the entered values until the server confirms success. Never auto-retry an uncertain request.
    $result = Invoke-Crm $endpoint $payload
    $script:lastSavedFingerprint = $fingerprint
    $script:lastSavedAt = Get-Date
    Clear-Form
    Show-Status "Saved. Customer ID: $($result.customerCode)" $false
  } catch {
    if ([int]$_.Exception.Response.StatusCode -eq 401) {
      End-Session $false
      Show-Status 'Your sign-in expired. Sign in again; what you typed is still there.' $true
    } elseif ([int]$_.Exception.Response.StatusCode -eq 403) { Show-Status 'Your account does not have permission for this operation. Contact an Office CRM administrator.' $true } else { Show-Status ((Get-ErrorText $_) + ' Your entries have been kept; check the CRM before trying again if the save may have reached the server.') $true }
  } finally { $ui.Save.IsEnabled = $true }
})

$app = New-Object System.Windows.Application
$app.ShutdownMode = 'OnExplicitShutdown'

$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = [System.Drawing.SystemIcons]::Application
$tray.Text = 'Office CRM quick entry'
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$menu.Items.Add('Open quick entry').Add_Click({ Show-Popup })
$menu.Items.Add('Sign out').Add_Click({ End-Session $true; Show-Popup })
$menu.Items.Add('Exit').Add_Click({ $tray.Visible = $false; $app.Shutdown() })
$tray.ContextMenuStrip = $menu
$tray.Add_DoubleClick({ Show-Popup })
$tray.Visible = $true

# Popup appears each time the CRM goes from on screen to minimized or closed.
$script:wasOnScreen = $false
$script:misses = 0
$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(700)
$timer.Add_Tick({
  $ids = [int[]]@(Get-Process -Name $browsers -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  if ([CrmWindows]::OnScreen($titlePattern, $ids)) {
    $script:wasOnScreen = $true; $script:misses = 0
  } elseif ($script:wasOnScreen) {
    $script:misses++   # two checks in a row, so a page reload does not trigger it
    if ($script:misses -ge 2) { $script:wasOnScreen = $false; Show-Popup }
  }
})
$timer.Start()

# Activity-based security lock: sign out after three hours without popup interaction.
$lockTimer = New-Object System.Windows.Threading.DispatcherTimer
$lockTimer.Interval = [TimeSpan]::FromMinutes(1)
$lockTimer.Add_Tick({
  if ($script:token -and ((Get-Date) - $script:lastActivity).TotalHours -ge 3) {
    End-Session $true
    Show-Status 'Automatically signed out after 3 hours of inactivity.' $true
    Show-Popup
  }
})
$lockTimer.Start()
$activity = { $script:lastActivity = Get-Date }
$window.Add_PreviewMouseDown($activity)
$window.Add_PreviewKeyDown($activity)
$window.Add_PreviewMouseWheel($activity)

# Lightweight live connection indicator. The request has a short timeout and does not block saves.
$connectionTimer = New-Object System.Windows.Threading.DispatcherTimer
$connectionTimer.Interval = [TimeSpan]::FromSeconds(30)
$connectionTimer.Add_Tick({
  $client = $null
  try {
    $uri = [Uri]$script:server
    $port = if ($uri.IsDefaultPort) { if ($uri.Scheme -eq 'https') { 443 } else { 80 } } else { $uri.Port }
    $client = New-Object System.Net.Sockets.TcpClient
    $pending = $client.BeginConnect($uri.Host, $port, $null, $null)
    if (-not $pending.AsyncWaitHandle.WaitOne(2000, $false)) { throw 'Connection timed out' }
    $client.EndConnect($pending)
    $ui.Connection.Text = '● Office CRM server reachable'
    $ui.Connection.Foreground = [Windows.Media.Brushes]::ForestGreen
  } catch {
    $ui.Connection.Text = '● Office CRM server unavailable'
    $ui.Connection.Foreground = [Windows.Media.Brushes]::Firebrick
  } finally { if ($client) { $client.Close() } }
})
$connectionTimer.Start()
$ui.Connection.Text = '● Checking server…'

Show-Popup
$app.Run() | Out-Null
$mutex.ReleaseMutex()
