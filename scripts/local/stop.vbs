' Reader local build - silent stop (no console window).
Option Explicit
Dim fso, sh, root, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = root
cmd = """" & root & "\runtime\node.exe"" """ & root & "\stop.js"""
sh.Run cmd, 0, False
