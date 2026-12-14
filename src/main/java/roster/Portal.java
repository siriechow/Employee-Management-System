package roster;

import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import java.util.*;

@SpringBootApplication
public class Portal {
    public static void main(String[] args) {
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"));
        SpringApplication.run(Portal.class,args);
    }

    @Bean BCryptPasswordEncoder encoder(){return new BCryptPasswordEncoder(12);}

    static String principal(Map<String,Object> account){
        return account.get("employee")+":"+UUID.nameUUIDFromBytes(account.get("hash").toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }
    @Bean UserDetailsService users(HrDao dao, BCryptPasswordEncoder encoder){
        String password=Objects.requireNonNull(System.getenv("ADMIN_PASSWORD"));
        if(password.isBlank()||password.length()<12||password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>72)
            throw new IllegalStateException("Set ADMIN_PASSWORD to 12-72 ASCII characters.");
        String admin=encoder.encode(password);
        return login -> {
            if(login.equals("admin")) return User.withUsername(login).password(admin).roles("ADMIN").build();
            var accounts=dao.rows("SELECT employee,hash FROM accounts JOIN employees ON employees.id=employee WHERE email=?",login);
            if(accounts.isEmpty()) throw new UsernameNotFoundException("Unknown account");
            var account=accounts.get(0);
            return User.withUsername(principal(account)).password(account.get("hash").toString()).roles("EMPLOYEE").build();
        };
    }

    @Bean SecurityFilterChain security(HttpSecurity http) throws Exception {
        return http.addFilterBefore(new LoginLimit(),org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter.class)
            .headers(h->h.contentSecurityPolicy(c->c.policyDirectives("default-src 'self'; script-src 'self'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"))
                .referrerPolicy(p->p.policy(org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER)))
            .authorizeHttpRequests(a->a
            .requestMatchers("/","/index.html","/app.js","/excel.js","/style.css","/csrf","/google/start","/google/callback","/privacy.js","/error").permitAll()
            .requestMatchers("/admin/**").hasRole("ADMIN")
            .requestMatchers("/employee/**").hasRole("EMPLOYEE")
            .anyRequest().authenticated())
            .formLogin(f->f.loginPage("/").loginProcessingUrl("/login")
                .successHandler((q,r,u)->r.setStatus(204)).failureHandler((q,r,e)->r.setStatus(401)).permitAll())
            .logout(l->l.logoutSuccessHandler((q,r,u)->r.setStatus(204)))
            .exceptionHandling(e->e.authenticationEntryPoint((q,r,x)->r.setStatus(401))).build();
    }
}

