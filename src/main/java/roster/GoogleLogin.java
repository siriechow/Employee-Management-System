package roster;

import com.fasterxml.jackson.databind.*;
import jakarta.servlet.http.*;
import java.net.*;
import java.net.http.*;
import java.security.*;
import java.time.Duration;
import java.util.*;
import java.util.stream.Collectors;
import static java.nio.charset.StandardCharsets.UTF_8;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.*;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.web.bind.annotation.*;

@RestController
class GoogleLogin {
    private final HrDao db;
    private final Api api;
    private final ObjectMapper json;
    private final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
    private final String id=System.getenv("GOOGLE_CLIENT_ID"), secret=System.getenv("GOOGLE_CLIENT_SECRET");
    private final String callback=System.getenv().getOrDefault("GOOGLE_REDIRECT_URI","http://127.0.0.1:8787/google/callback");
    private final SecureRandom random=new SecureRandom();
    private record Flow(String state,String verifier,long expires,String principal){}
    GoogleLogin(HrDao db,Api api,ObjectMapper json){this.db=db;this.api=api;this.json=json;}

    static boolean enabled(){
        return !System.getenv().getOrDefault("GOOGLE_CLIENT_ID","").isBlank()
            && !System.getenv().getOrDefault("GOOGLE_CLIENT_SECRET","").isBlank();
    }
    private String encode(byte[] raw){return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);}
    private String nonce(){byte[] raw=new byte[32];random.nextBytes(raw);return encode(raw);}
    private String params(Map<String,String> map){
        return map.entrySet().stream().map(e->e.getKey()+"="+URLEncoder.encode(e.getValue(),UTF_8)).collect(Collectors.joining("&"));
    }
    @PostMapping("/google/start")
    Map<String,String> start(HttpSession session,Authentication auth) throws Exception {
        if(!enabled() || (auth!=null && auth.getName().equals("admin"))) throw new IllegalArgumentException();
        var flow=new Flow(nonce(),nonce(),System.currentTimeMillis()+300000,auth==null?"":auth.getName());
        session.setAttribute("googleFlow",flow);
        var challenge=encode(MessageDigest.getInstance("SHA-256").digest(flow.verifier.getBytes(UTF_8)));
        return Map.of("url","https://accounts.google.com/o/oauth2/v2/auth?"+params(Map.of(
            "client_id",id,"redirect_uri",callback,"response_type","code","scope","openid email",
            "prompt","select_account","state",flow.state,"code_challenge",challenge,"code_challenge_method","S256")));
    }
    private JsonNode fetch(HttpRequest.Builder builder) throws Exception {
        var result=client.send(builder.timeout(Duration.ofSeconds(10)).build(),HttpResponse.BodyHandlers.ofString());
        if(result.statusCode()!=200) throw new SecurityException();
        return json.readTree(result.body());
    }
    @GetMapping("/google/callback")
    void finish(HttpServletRequest req,HttpServletResponse res,Authentication auth) throws java.io.IOException {
        String target="/?google=failed";
        try{
            var session=req.getSession(false);
            if(!enabled()||session==null)throw new SecurityException();
            Flow flow;
            synchronized(session){
                flow=(Flow)session.getAttribute("googleFlow");
                if(flow==null||!flow.state.equals(req.getParameter("state"))) throw new SecurityException();
                session.removeAttribute("googleFlow");
            }
            if(flow.expires<System.currentTimeMillis()||!flow.principal.equals(auth==null?"":auth.getName()))throw new SecurityException();
            String body=params(Map.of("client_id",id,"client_secret",secret,"redirect_uri",callback,
                "code",req.getParameter("code"),"code_verifier",flow.verifier,"grant_type","authorization_code"));
            var tokens=fetch(HttpRequest.newBuilder(URI.create("https://oauth2.googleapis.com/token"))
                .header("Content-Type","application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(body)));
            var identity=fetch(HttpRequest.newBuilder(URI.create("https://openidconnect.googleapis.com/v1/userinfo"))
                .header("Authorization","Bearer "+tokens.required("access_token").asText()));
            String sub=identity.required("sub").asText(), email=identity.required("email").asText();
            if(!identity.path("email_verified").asBoolean()||sub.isBlank()||email.isBlank())throw new SecurityException();
            if(auth!=null){
                api.link(auth,sub,email);
                target="/?google=linked";
            }else{
                var rows=db.rows("SELECT employee,hash,email FROM google_links JOIN accounts USING(employee) JOIN employees ON employees.id=employee WHERE subject=?",sub);
                if(rows.size()!=1 || !email.equalsIgnoreCase(rows.get(0).get("email").toString()))throw new SecurityException();
                var row=rows.get(0);
                var user=User.withUsername(Portal.principal(row)).password("").roles("EMPLOYEE").build();
                var context=SecurityContextHolder.createEmptyContext();
                context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(user,null,user.getAuthorities()));
                req.changeSessionId();
                new HttpSessionCsrfTokenRepository().saveToken(null,req,res);
                new HttpSessionSecurityContextRepository().saveContext(context,req,res);
                target="/";
            }
        }catch(Exception ignored){ /* Never log authorization codes or tokens. */ }
        res.sendRedirect(target);
    }
}
