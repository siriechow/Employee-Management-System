package roster;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.*;
import org.springframework.web.filter.OncePerRequestFilter;

class LoginLimit extends OncePerRequestFilter {
    private final Map<String,Deque<Long>> attempts=new LinkedHashMap<>();
    private synchronized boolean allowed(String address){
        long now=System.currentTimeMillis();
        if(attempts.size()>=4096&&!attempts.containsKey(address))attempts.remove(attempts.keySet().iterator().next());
        var queue=attempts.computeIfAbsent(address,k->new ArrayDeque<>());
        while(!queue.isEmpty()&&queue.peekFirst()<now-60000)queue.removeFirst();
        if(queue.size()>=12)return false;
        queue.addLast(now);
        return true;
    }
    protected void doFilterInternal(HttpServletRequest q,HttpServletResponse r,FilterChain chain) throws IOException,ServletException {
        if(q.getMethod().equals("POST") && Set.of("/login","/google/start").contains(q.getServletPath()) && !allowed(q.getRemoteAddr())){
            r.setHeader("Retry-After","60");
            r.setStatus(429);
            return;
        }
        chain.doFilter(q,r);
    }
}
