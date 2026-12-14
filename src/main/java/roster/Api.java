package roster;

import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.math.BigDecimal;
import org.springframework.dao.*;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static java.nio.charset.StandardCharsets.UTF_8;

@RestController
@Transactional
public class Api {
    private final HrDao db;
    private final BCryptPasswordEncoder encoder;
    private final ApplicationEventPublisher events;
    Api(HrDao db,BCryptPasswordEncoder encoder,ApplicationEventPublisher events){
        this.events=events;this.db=db;this.encoder=encoder;}

    @GetMapping("/csrf")
    Map<String,Object> csrf(CsrfToken token,Authentication auth){
        return Map.of("token",token.getToken(),"signedIn",auth!=null,"google",GoogleLogin.enabled());
    }

    private int employee(Authentication auth){
        int id=Integer.parseInt(auth.getName().split(":")[0]);
        var hashes=db.rows("SELECT hash FROM accounts WHERE employee=? FOR UPDATE",id);
        if(hashes.isEmpty() || !auth.getName().equals(id+":"+UUID.nameUUIDFromBytes(hashes.get(0).get("hash").toString().getBytes())))
            throw new IllegalArgumentException("Account changed. Sign out and log in again.");
        return id;
    }

    public void link(Authentication auth,String subject,String email){
        int id=employee(auth);
        var row=db.rows("SELECT email FROM employees WHERE id=?",id).get(0);
        if(!email.equalsIgnoreCase(row.get("email").toString())) throw new IllegalArgumentException("Email mismatch.");
        db.one("INSERT INTO google_links VALUES(?,?)",id,subject);
        db.audit("#"+id,"Linked Google account");
    }

    @PostMapping("/employee/unlink")
    void unlink(Authentication auth){
        int id=employee(auth);
        db.one("DELETE FROM google_links WHERE employee=?",id);
        db.audit("#"+id,"Unlinked Google account");
    }

    @GetMapping("/data")
    Map<String,Object> data(Authentication auth){
        boolean admin=auth.getName().equals("admin");
        int id=admin?0:employee(auth);
        var data=new HashMap<String,Object>();
        data.put("admin",admin);
        if(!admin)data.put("linked",!db.rows("SELECT employee FROM google_links WHERE employee=?",id).isEmpty());
        data.put("today",LocalDate.now());
        data.put("people",db.rows("SELECT e.*,a.photo FROM employees e LEFT JOIN accounts a ON e.id=a.employee WHERE ?=0 OR e.id=? ORDER BY name",id,id));
        String join=" JOIN employees e ON e.id=t.employee WHERE (?=0 OR employee=?) ";
        data.put("attendance",db.rows("SELECT e.name,t.employee,CAST(workday AS CHAR) AS dayText,CAST(arrival AS CHAR) AS arrival,CAST(departure AS CHAR) AS departure FROM attendance t"+join+"ORDER BY workday DESC,arrival DESC",id,id));
        data.put("leave",db.rows("SELECT e.name,t.id,t.employee,CAST(starts AS CHAR) AS starts,CAST(ends AS CHAR) AS ends,reason,status,(SELECT payload FROM encrypted_reasons WHERE request_id=t.id) AS encrypted FROM requests t"+join+"ORDER BY t.id DESC",id,id));
        data.put("pay",db.rows("SELECT e.name,t.*,gross-deductions AS net FROM payslips t"+join+"ORDER BY period DESC",id,id));
        if(admin){
            data.put("departments",db.rows("SELECT d.name,COUNT(e.id) AS total FROM departments d LEFT JOIN employees e ON e.department=d.name GROUP BY d.name ORDER BY d.name"));
            data.put("activity",db.rows("SELECT actor,event,CAST(created AS CHAR) AS created FROM activity ORDER BY id DESC LIMIT 500"));
        }
        return data;
    }

    static String field(Map<String,String> p,String key,int max){
        String s=p.getOrDefault(key,"").strip();
        if(s.isEmpty()||s.length()>max||s.chars().anyMatch(Character::isISOControl))
            throw new IllegalArgumentException("Check "+key+" (maximum "+max+" characters).");
        return s;
    }

    @PostMapping("/admin/save")
    void save(@RequestParam Map<String,String> p){
        String email=field(p,"email",160);
        if(!email.matches("[^@\\s]+@[^@\\s.]+(\\.[^@\\s.]+)+")) throw new IllegalArgumentException("Invalid email.");
        int id=Integer.parseInt(p.getOrDefault("id","0"));
        if(id>0){
            var old=db.rows("SELECT email FROM employees WHERE id=? FOR UPDATE",id);
            if(old.isEmpty())throw new IllegalArgumentException("Employee unavailable.");
            boolean changed=!email.equalsIgnoreCase(old.get(0).get("email").toString());
            if(changed||!p.getOrDefault("password","").isEmpty())db.update("DELETE FROM google_links WHERE employee=?",id);
            if(changed && p.getOrDefault("password","").isEmpty() && !db.rows("SELECT employee FROM accounts WHERE employee=?",id).isEmpty())
                throw new IllegalArgumentException("Set a new password when changing an active login email.");
        }
        int key=db.save(id,field(p,"name",80),email,field(p,"role",80),field(p,"department",80));
        String pass=p.getOrDefault("password","");
        if(!pass.isEmpty()){
            if(pass.isBlank()||pass.length()<10||pass.getBytes(UTF_8).length>72)
                throw new IllegalArgumentException("Use at least 10 characters and up to 72 bytes.");
            String hash=encoder.encode(pass);
            db.update("INSERT INTO accounts(employee,hash) VALUES(?,?) ON DUPLICATE KEY UPDATE hash=?",key,hash,hash);
        }
        db.audit("admin",(id==0?"Added":"Updated")+" employee #"+key);
    }

    @PostMapping("/admin/delete")
    void delete(@RequestParam int id){
        db.update("DELETE FROM encrypted_reasons WHERE request_id IN (SELECT id FROM requests WHERE employee=?)",id);
        for(String table:List.of("google_links","accounts","attendance","requests","payslips"))
            db.update("DELETE FROM "+table+" WHERE employee=?",id);
        db.one("DELETE FROM employees WHERE id=?",id);
        db.audit("admin","Deleted employee #"+id+" and associated records");
    }

    @PostMapping("/admin/department")
    void department(@RequestParam Map<String,String> p){
        String name=field(p,"department",80);
        if(p.containsKey("remove"))
            db.one("DELETE FROM departments WHERE name=? AND NOT EXISTS(SELECT 1 FROM employees WHERE department=?)",name,name);
        else db.one("INSERT INTO departments VALUES(?)",name);
        db.audit("admin",(p.containsKey("remove")?"Removed ":"Added ")+name);
    }

    @PostMapping("/employee/clock")
    void clock(Authentication auth,@RequestParam String action){
        int id=employee(auth);
        LocalDate day=LocalDate.now();
        LocalTime time=LocalTime.now().withNano(0);
        if(action.equals("in")) db.one("INSERT INTO attendance(employee,workday,arrival) VALUES(?,?,?)",id,day,time);
        else if(action.equals("out")) db.one("UPDATE attendance SET departure=? WHERE employee=? AND workday=? AND departure IS NULL",time,id,day);
        else throw new IllegalArgumentException("Invalid action.");
        db.audit("#"+id,"Checked "+action);
    }

    @PostMapping("/employee/leave")
    void leave(Authentication auth,@RequestParam Map<String,String> p){
        int id=employee(auth);
        LocalDate start=LocalDate.parse(p.get("starts")),end=LocalDate.parse(p.get("ends"));
        if(start.isBefore(LocalDate.now())||end.isBefore(start)||end.getYear()>9999)
            throw new IllegalArgumentException("Select a valid current or future date range.");
        if(!db.rows("SELECT id FROM requests WHERE employee=? AND status<>'Rejected' AND starts<=? AND ends>=?",id,end,start).isEmpty())
            throw new IllegalArgumentException("These dates overlap another request.");
        String payload=field(p,"encrypted",1600);
        if(p.containsKey("reason") || !payload.matches("v1:[A-Za-z0-9+/]{16}:[A-Za-z0-9+/]{22,1400}={0,2}"))
            throw new IllegalArgumentException("Encrypted reason required.");
        db.one("INSERT INTO requests(employee,starts,ends,reason) VALUES(?,?,?,?)",id,start,end,"Encrypted");
        db.one("INSERT INTO encrypted_reasons VALUES(LAST_INSERT_ID(),?)",payload);
        db.audit("#"+id,"Requested leave");
    }

    @PostMapping("/admin/decision")
    void decision(@RequestParam int id,@RequestParam String status){
        if(!List.of("Approved","Rejected").contains(status)) throw new IllegalArgumentException("Invalid decision.");
        db.one("UPDATE requests SET status=? WHERE id=? AND status='Pending'",status,id);
        var recipient=db.rows("SELECT email FROM employees JOIN requests ON employee=employees.id WHERE requests.id=?",id);
        events.publishEvent(new Notice(recipient.get(0).get("email").toString(),"Your leave request was "+status.toLowerCase()+". Sign in to Roster for details."));
        db.audit("admin",status+" leave #"+id);
    }

    @PostMapping("/admin/pay")
    void pay(@RequestParam int employee,@RequestParam String period,@RequestParam BigDecimal gross,@RequestParam BigDecimal deductions){
        if(!period.matches("[1-9]\\d{3}-(0[1-9]|1[0-2])")||gross.signum()<=0||deductions.signum()<0||
            deductions.compareTo(gross)>0||gross.scale()>2||deductions.scale()>2||gross.compareTo(new BigDecimal("10000000000"))>=0)
            throw new IllegalArgumentException("Check pay period, gross and deductions.");
        db.one("INSERT INTO payslips SELECT id,?,?,? FROM employees WHERE id=?",period,gross,deductions,employee);
        var recipient=db.rows("SELECT email FROM employees WHERE id=?",employee);
        events.publishEvent(new Notice(recipient.get(0).get("email").toString(),"Your "+period+" payslip is available in Roster."));
        db.audit("admin","Issued "+period+" payslip for #"+employee);
    }

    @PostMapping("/employee/photo")
    void photo(Authentication auth,@RequestParam String photo){
        int id=employee(auth);
        if(photo.length()>180000||!photo.startsWith("data:image/jpeg;base64,")||!photo.substring(23).matches("[a-zA-Z0-9+/=]+"))
            throw new IllegalArgumentException("Choose a smaller JPEG image.");
        db.one("UPDATE accounts SET photo=? WHERE employee=?",photo,id);
        db.audit("#"+id,"Updated photo");
    }

    @ExceptionHandler(IllegalArgumentException.class)
    ResponseEntity<String> invalid(IllegalArgumentException ex){return ResponseEntity.badRequest().body(ex.getMessage());}
    @ExceptionHandler(DateTimeParseException.class)
    ResponseEntity<String> date(){return ResponseEntity.badRequest().body("Invalid date.");}
    @ExceptionHandler(DuplicateKeyException.class)
    ResponseEntity<String> duplicate(){return ResponseEntity.status(409).body("This entry already exists. Check the email, day or pay period.");}
    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<String> database(DataAccessException ex){
        System.err.println(ex.getClass().getSimpleName());
        return ResponseEntity.status(503).body("Database operation failed.");
    }
}


