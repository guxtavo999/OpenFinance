' Abre o Meu Open Finance (Electron) sem janela de terminal.
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

pasta = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = pasta
shell.Run """" & pasta & "\node_modules\electron\dist\electron.exe"" .", 0, False
