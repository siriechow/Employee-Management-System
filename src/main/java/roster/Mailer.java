package roster;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

record Notice(String email,String message) {}

@Component
class Mailer {
    @TransactionalEventListener
    public void send(Notice notice){
        if(System.getenv("ROSTER_SMTP_HOST")==null) return;
        try {
            var proc=new ProcessBuilder("powershell.exe","-NoProfile","-NonInteractive","-File","notify.ps1");
            var env=proc.environment();
            env.remove("DB_PASSWORD");
            env.remove("ADMIN_PASSWORD");
            env.put("ROSTER_TO",notice.email());
            env.put("ROSTER_MESSAGE",notice.message());
            Process p=proc.start();
            if(!p.waitFor(15,TimeUnit.SECONDS)) p.destroyForcibly();
            if(p.isAlive()||p.exitValue()!=0) System.err.println("SMTP notification failed.");
        }catch(Exception ex){
            System.err.println("SMTP notification unavailable.");
        }
    }
}
