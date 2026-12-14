$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if(!$env:DB_URL){. .\database.ps1}
if(!$env:ADMIN_PASSWORD){
    if(!(Test-Path admin.local)){[guid]::NewGuid().ToString('N') | Set-Content admin.local -Encoding ascii}
    $env:ADMIN_PASSWORD=(Get-Content admin.local -Raw).Trim()
}
if($env:ADMIN_PASSWORD.Length -lt 12){throw 'Use at least 12 characters for ADMIN_PASSWORD'}
$repo="$HOME\.m2\repository"
if(Test-Path .maven-cache){$repo="$PWD\.maven-cache"}
$jars=Get-Content dependencies.txt | ForEach-Object {Join-Path $repo $_}
if($jars | Where-Object {!(Test-Path $_)}){
    mvn.cmd -q package
    if($LASTEXITCODE){throw 'Build failed'}
    java -jar target/roster-1.0.jar
} else {
    $classpath=$jars -join ';'
    $sources=Get-ChildItem src/main/java/roster/*.java | ForEach-Object FullName
    javac -encoding UTF-8 -parameters -cp $classpath -d target/classes $sources
    if($LASTEXITCODE){throw 'Compilation failed'}
    java -cp "src/main/resources;target/classes;$classpath" roster.Portal
}

