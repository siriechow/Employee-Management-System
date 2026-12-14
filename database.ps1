$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$mysql="C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqld.exe"
if (!(Test-Path testdb)) {
    & $mysql --no-defaults --initialize-insecure "--datadir=$PWD\testdb" --console
    if ($LASTEXITCODE) {throw 'Initialization failed'}
}
if (!(Test-Path password.local)) {
    $password=[guid]::NewGuid().ToString('N')
    $password | Set-Content password.local -Encoding ascii
    @"
ALTER USER 'root'@'localhost' IDENTIFIED BY '$([guid]::NewGuid().ToString('N'))';
CREATE DATABASE IF NOT EXISTS directory CHARACTER SET utf8mb4;
CREATE USER IF NOT EXISTS 'directory'@'localhost' IDENTIFIED BY '$password';
GRANT SELECT,INSERT,UPDATE,DELETE,CREATE ON directory.* TO 'directory'@'localhost';
"@ | Set-Content init.local -Encoding ascii
}
$env:DB_PASSWORD=Get-Content password.local
$arguments='--no-defaults --datadir="'+$PWD+'\testdb" --port=33571 --bind-address=127.0.0.1 --mysqlx=OFF'
if(Test-Path init.local){$arguments+=' --init-file="'+$PWD+'\init.local"'}
$running=$false
try {
    $client=[Net.Sockets.TcpClient]::new('127.0.0.1',33571)
    $client.Dispose()
    $running=$true
} catch {}
if(!$running){
    $server=Start-Process $mysql -ArgumentList $arguments -WindowStyle Hidden -PassThru
    $server.Id | Set-Content server.local
    for($i=0;$i -lt 60;$i++){
        if($server.HasExited){throw 'Check MySQL error log in testdb'}
        try {$client=[Net.Sockets.TcpClient]::new('127.0.0.1',33571); $client.Dispose(); break} catch {Start-Sleep 1}
    }
    if(Test-Path testdb\directory){Remove-Item init.local -ErrorAction SilentlyContinue}
}

