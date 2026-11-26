const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.join(__dirname, '..');
const exportDir = path.join(rootDir, 'export');
const assetsDir = path.join(rootDir, 'assets');
const publicDir = path.join(rootDir, 'public');
const buildDir = path.join(rootDir, 'build');

if (!fs.existsSync(exportDir)) {
  fs.mkdirSync(exportDir, { recursive: true });
}

// Ensure AppData\Local\CrispyBurger exists for comma-free icon storage
const localAppData = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || 'C:\\Users\\Burgos', 'AppData', 'Local');
const appDataCrispyDir = path.join(localAppData, 'CrispyBurger');
if (!fs.existsSync(appDataCrispyDir)) {
  fs.mkdirSync(appDataCrispyDir, { recursive: true });
}

// Auto-detect and update LAN IP in lanConfig.json
console.log('📡 Detectando IP LAN de la computadora...');
try {
  execSync('node scripts/print-lan.js', { cwd: rootDir, stdio: 'inherit' });
} catch (e) {
  console.warn('⚠️ Advertencia al detectar IP LAN:', e.message);
}

// 1. Generar icono oficial Crispy Burger en formato PNG y formato ICO multi-resolución de Windows (256, 128, 64, 48, 32, 16)
const srcIcon = path.join(assetsDir, 'icon.png');
const exportPngIcon = path.join(exportDir, 'crispy_icon.png');
const exportIcoIcon = path.join(exportDir, 'crispy_icon.ico');
const safeIcoIcon = path.join(appDataCrispyDir, 'crispy_icon.ico');
const publicFavicon = path.join(publicDir, 'favicon.ico');
const buildFavicon = path.join(buildDir, 'favicon.ico');

console.log('🎨 Generando iconos oficiales multi-resolución para Windows Explorer...');
if (fs.existsSync(srcIcon)) {
  const pngBuffer = fs.readFileSync(srcIcon);
  fs.writeFileSync(exportPngIcon, pngBuffer);
  fs.writeFileSync(path.join(exportDir, 'pizza_icon.png'), pngBuffer);

  const makeIcoPs = path.join(rootDir, 'temp_make_ico.ps1');
  const psIcoScript = `
Add-Type -AssemblyName System.Drawing

$src = "${srcIcon.replace(/\\/g, '\\\\')}"
if (-not (Test-Path -LiteralPath $src)) { exit 1 }

$img = [System.Drawing.Image]::FromFile($src)
$sizes = @(256, 128, 64, 48, 32, 16)
$pngStreams = @()

foreach ($s in $sizes) {
  $bmp = New-Object System.Drawing.Bitmap $s, $s
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.DrawImage($img, 0, 0, $s, $s)
  $g.Dispose()

  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  $pngStreams += ,$ms.ToArray()
  $ms.Dispose()
}
$img.Dispose()

$count = $sizes.Count
$header = New-Object byte[] 6
$header[0] = 0; $header[1] = 0
$header[2] = 1; $header[3] = 0
$header[4] = [byte]$count; $header[5] = 0

$offset = 6 + (16 * $count)
$entries = @()

for ($i = 0; $i -lt $count; $i++) {
  $s = $sizes[$i]
  $data = $pngStreams[$i]
  $entry = New-Object byte[] 16
  $entry[0] = if ($s -eq 256) { [byte]0 } else { [byte]$s }
  $entry[1] = if ($s -eq 256) { [byte]0 } else { [byte]$s }
  $entry[2] = 0
  $entry[3] = 0
  $entry[4] = 1; $entry[5] = 0
  $entry[6] = 32; $entry[7] = 0
  
  $len = $data.Length
  $entry[8] = [byte]($len -band 0xFF)
  $entry[9] = [byte](($len -shr 8) -band 0xFF)
  $entry[10] = [byte](($len -shr 16) -band 0xFF)
  $entry[11] = [byte](($len -shr 24) -band 0xFF)
  
  $entry[12] = [byte]($offset -band 0xFF)
  $entry[13] = [byte](($offset -shr 8) -band 0xFF)
  $entry[14] = [byte](($offset -shr 16) -band 0xFF)
  $entry[15] = [byte](($offset -shr 24) -band 0xFF)
  
  $entries += ,$entry
  $offset += $len
}

$destList = @(
  "${exportIcoIcon.replace(/\\/g, '\\\\')}",
  "${safeIcoIcon.replace(/\\/g, '\\\\')}",
  "${publicFavicon.replace(/\\/g, '\\\\')}",
  "${path.join(exportDir, 'pizza_icon.ico').replace(/\\/g, '\\\\')}"
)

foreach ($dest in $destList) {
  $dir = [System.IO.Path]::GetDirectoryName($dest)
  if (-not (Test-Path -LiteralPath $dir)) { [System.IO.Directory]::CreateDirectory($dir) | Out-Null }
  $fs = [System.IO.File]::Create($dest)
  $fs.Write($header, 0, 6)
  for ($i = 0; $i -lt $count; $i++) { $fs.Write($entries[$i], 0, 16) }
  for ($i = 0; $i -lt $count; $i++) { $d = $pngStreams[$i]; $fs.Write($d, 0, $d.Length) }
  $fs.Close()
}
`;
  try {
    fs.writeFileSync(makeIcoPs, psIcoScript);
    execSync(`powershell -ExecutionPolicy Bypass -File "${makeIcoPs}"`, { stdio: 'inherit' });
  } catch (err) {
    console.warn('⚠️ Advertencia en generación de ICO por PowerShell:', err.message);
  } finally {
    if (fs.existsSync(makeIcoPs)) fs.unlinkSync(makeIcoPs);
  }

  if (fs.existsSync(exportIcoIcon) && fs.existsSync(buildDir)) {
    fs.copyFileSync(exportIcoIcon, buildFavicon);
  }
}

// 2. Generar archivos ejecutables VBS y BAT que abren el POS con la IP LAN vigente.
const crispyVbsPath = path.join(exportDir, 'CrispyPOS.vbs');
const vbsContent = `' =========================================================
' CRISPY BURGER POS - EJECUTABLE DE ESCRITORIO PC
' =========================================================
Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

strPath = fso.GetParentFolderName(WScript.ScriptFullName)
strRoot = fso.GetParentFolderName(strPath)

' El lanzador Node espera el backend y abre Chrome con su IP LAN actual.
WshShell.Run "cmd /c cd /d """ & strRoot & """ && node scripts\\launch-pos.js", 0, False
`;
fs.writeFileSync(crispyVbsPath, vbsContent);

// Generar también script .BAT de inicio directo con consola
const crispyBatPath = path.join(exportDir, 'CrispyPOS_Con_Consola.bat');
const batContent = `@echo off
title SERVIDOR & POS CRISPY BURGER
cd /d "%~dp0.."
node scripts\\launch-pos.js
`;
fs.writeFileSync(crispyBatPath, batContent);

// 3. Crear accesos directos actualizados para export/ y el Escritorio de Windows.
const psScriptPath = path.join(rootDir, 'create_shortcut.ps1');
const psScriptContent = `
$WshShell = New-Object -ComObject WScript.Shell
$desktopDir = [Environment]::GetFolderPath('Desktop')

# Eliminar accesos directos legados de Basilico SOLO dentro de export/ (NUNCA en el Escritorio del usuario)
$legacyShortcuts = @(
  (Join-Path '${exportDir}' 'Basilico Pizzeria.lnk'),
  (Join-Path '${exportDir}' 'BasilicoPOS.vbs'),
  (Join-Path '${exportDir}' 'BasilicoPOS_Con_Consola.bat')
)
foreach ($legacy in $legacyShortcuts) {
  if (Test-Path -LiteralPath $legacy) {
    Remove-Item -LiteralPath $legacy -Force -ErrorAction SilentlyContinue
  }
}

# Icono seguro sin comas en la ruta:
$safeIcon = '${safeIcoIcon}'
if (-not (Test-Path -LiteralPath $safeIcon)) {
  $safeIcon = '${exportIcoIcon}'
}

$shortcutConfigs = @(
  @{ Path = (Join-Path '${exportDir}' 'Crispy Burger.lnk'); Target = '${crispyVbsPath}'; Desc = "Crispy Burger - Sistema POS & KDS" },
  @{ Path = (Join-Path $desktopDir 'Crispy Burger.lnk'); Target = '${crispyVbsPath}'; Desc = "Crispy Burger - Sistema POS & KDS" }
)

$timestamp = Get-Date
foreach ($cfg in $shortcutConfigs) {
  $Shortcut = $WshShell.CreateShortcut($cfg.Path)
  $Shortcut.TargetPath = $cfg.Target
  $Shortcut.WorkingDirectory = '${rootDir}'
  $Shortcut.IconLocation = "$safeIcon,0"
  $Shortcut.Description = $cfg.Desc
  $Shortcut.Save()
  if (Test-Path -LiteralPath $cfg.Path) {
    $shortcutItem = Get-Item -LiteralPath $cfg.Path
    $shortcutItem.CreationTime = $timestamp
    $shortcutItem.LastWriteTime = $timestamp
  }
}

# Notificar a Windows Explorer para actualizar caché de iconos inmediatamente
$code = @'
using System;
using System.Runtime.InteropServices;
public class ShellHelper {
    [DllImport("shell32.dll")]
    public static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2);
}
'@
try {
  Add-Type -TypeDefinition $code -ErrorAction SilentlyContinue
  [ShellHelper]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
} catch {}
`;

fs.writeFileSync(psScriptPath, psScriptContent);

try {
  execSync(`powershell -ExecutionPolicy Bypass -File "${psScriptPath}"`, { stdio: 'inherit' });
} catch (e) {
  console.log('Advertencia al crear acceso directo PowerShell:', e.message);
} finally {
  if (fs.existsSync(psScriptPath)) {
    fs.unlinkSync(psScriptPath);
  }
}

// 4. Copiar icono también a build/ si build ya existe
if (fs.existsSync(exportIcoIcon) && fs.existsSync(buildDir)) {
  fs.copyFileSync(exportIcoIcon, buildFavicon);
}

const exportedLauncherPaths = [crispyVbsPath, crispyBatPath];
for (const launcherPath of exportedLauncherPaths) {
  if (fs.existsSync(launcherPath)) {
    const timestamp = new Date();
    fs.utimesSync(launcherPath, timestamp, timestamp);
  }
}

console.log('\n============================================================');
console.log(' 🍔 CRISPY BURGER POS - ARCHIVOS DE EXPORTACIÓN Y EJECUTABLE');
console.log('============================================================');
console.log(' 📂 Carpeta Export: ' + exportDir);
console.log(' 💻 Ejecutable Silencioso PC: ' + crispyVbsPath);
console.log(' 💻 Ejecutable Consola PC: ' + crispyBatPath);
console.log(' 🔗 Acceso Directo PC: ' + path.join(exportDir, 'Crispy Burger.lnk'));
console.log(' 🖥️ Acceso Directo Escritorio: ' + path.join(process.env.USERPROFILE || 'C:\\Users\\Burgos', 'Desktop', 'Crispy Burger.lnk'));
console.log(' 🖼️ Icono oficial (.ico): ' + safeIcoIcon);
console.log('============================================================\n');
