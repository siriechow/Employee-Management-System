$ErrorActionPreference='Stop'
$client=[Net.Mail.SmtpClient]::new($env:ROSTER_SMTP_HOST,587)
$client.EnableSsl=$true
$client.Timeout=10000
$client.Credentials=[Net.NetworkCredential]::new($env:ROSTER_SMTP_USER,$env:ROSTER_SMTP_PASSWORD)
try {
    $to=[Net.Mail.MailAddress]::new($env:ROSTER_TO)
    if($to.Address -ne $env:ROSTER_TO){throw 'Invalid destination'}
    $client.Send($env:ROSTER_SMTP_FROM,$to.Address,'Roster update',$env:ROSTER_MESSAGE)
} finally {$client.Dispose()}
