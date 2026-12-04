[Setup]
AppName=Studio Logo Placer
AppVersion=10.0
AppPublisher=Studio Tools
DefaultDirName={commonpf32}\Common Files\Adobe\CEP\extensions\SmartLogoPlacer
DisableDirPage=yes
DisableProgramGroupPage=yes
OutputDir=Output
OutputBaseFilename=StudioLogoPlacer_Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
CloseApplications=force
CloseApplicationsFilter=Photoshop.exe

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Dirs]
Name: "{app}\StudioData"; Permissions: users-full
Name: "{app}\StudioData\AutoBatch"; Permissions: users-full

[Files]
Source: "SmartLogoPlacer\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Registry]
Root: HKCU; Subkey: "Software\Adobe\CSXS.6"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"; Flags: createvalueifdoesntexist
Root: HKCU; Subkey: "Software\Adobe\CSXS.7"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"; Flags: createvalueifdoesntexist
Root: HKCU; Subkey: "Software\Adobe\CSXS.8"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"; Flags: createvalueifdoesntexist
Root: HKCU; Subkey: "Software\Adobe\CSXS.9"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"; Flags: createvalueifdoesntexist
Root: HKCU; Subkey: "Software\Adobe\CSXS.10"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"; Flags: createvalueifdoesntexist
Root: HKCU; Subkey: "Software\Adobe\CSXS.11"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"; Flags: createvalueifdoesntexist
Root: HKCU; Subkey: "Software\Adobe\CSXS.12"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"; Flags: createvalueifdoesntexist

[Code]
function FindPhotoshopExe(Param: String): String;
var
  Versions: array[0..11] of String;
  I: Integer;
  Candidate: String;
begin
  Versions[0] := '2026'; Versions[1] := '2025'; Versions[2] := '2024';
  Versions[3] := '2023'; Versions[4] := '2022'; Versions[5] := '2021';
  Versions[6] := '2020'; Versions[7] := 'CC 2019'; Versions[8] := 'CC 2018';
  Versions[9] := 'CC 2017'; Versions[10] := 'CC 2015.5'; Versions[11] := 'CC 2015';
  Result := '';
  for I := 0 to 11 do
  begin
    Candidate := ExpandConstant('{commonpf64}\Adobe\Adobe Photoshop ') + Versions[I] + '\Photoshop.exe';
    if FileExists(Candidate) then begin Result := Candidate; Exit; end;
  end;
end;

function HasPhotoshopExe(): Boolean;
begin
  Result := (FindPhotoshopExe('') <> '');
end;

[Run]
Filename: "{code:FindPhotoshopExe}"; Description: "Launch Adobe Photoshop"; Flags: nowait postinstall skipifsilent; Check: HasPhotoshopExe