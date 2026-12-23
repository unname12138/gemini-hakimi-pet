Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
Set env = shell.Environment("PROCESS")
On Error Resume Next
env.Remove("ELECTRON_RUN_AS_NODE")
On Error GoTo 0
baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
electronExe = baseDir & "\node_modules\electron\dist\electron.exe"
shell.CurrentDirectory = baseDir
If fso.FileExists(electronExe) Then
  shell.Run """" & electronExe & """ .", 0, False
Else
  shell.Run "cmd /c set ELECTRON_RUN_AS_NODE=& npm start", 0, False
End If
