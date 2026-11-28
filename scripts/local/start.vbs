' Reader local build - silent start (no console window).
' Paths are derived from this script's own location, so the folder can be
' renamed or moved to another drive without editing anything.
Option Explicit
Dim fso, sh, root, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = root
cmd = """" & root & "\runtime\node.exe"" """ & root & "\launch.js"""
sh.Run cmd, 0, False
