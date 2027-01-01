# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Randy Billa
# Tient le fichier du programme pendant quelques secondes, sans que l'installateur ait le droit de fermer ce
# script (comme un antivirus) : lancé par essai-installateur-tenu.mjs.
param([string]$fichier, [int]$secondes = 9)
Add-Type @'
using System; using System.Runtime.InteropServices;
public class Droits {
  [DllImport("kernel32.dll")] public static extern IntPtr GetCurrentProcess();
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool ConvertStringSecurityDescriptorToSecurityDescriptor(string s, uint r, out IntPtr d, IntPtr n);
  [DllImport("advapi32.dll", SetLastError = true)] public static extern bool SetKernelObjectSecurity(IntPtr h, uint i, IntPtr d);
}
'@
$d = [IntPtr]::Zero
# Personne ne peut arrêter ce processus (0x0001) ; tout le monde peut le regarder.
[void][Droits]::ConvertStringSecurityDescriptorToSecurityDescriptor('D:(D;;0x0001;;;WD)(A;;0x1F0400;;;WD)', 1, [ref]$d, [IntPtr]::Zero)
"droits : $([Droits]::SetKernelObjectSecurity([Droits]::GetCurrentProcess(), 4, $d))"
$f = [IO.File]::Open($fichier, 'Open', 'Read', 'ReadWrite')
Start-Sleep $secondes
$f.Close()
