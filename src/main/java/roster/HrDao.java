package roster;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import java.util.*;

@Repository
public class HrDao {
    private final JdbcTemplate db;
    HrDao(JdbcTemplate db){this.db=db;}

    List<Map<String,Object>> rows(String sql,Object... args){return db.queryForList(sql,args);}
    int update(String sql,Object... args){return db.update(sql,args);}
    void one(String sql,Object... args){
        if(update(sql,args)!=1) throw new IllegalArgumentException("Record unavailable or already processed.");
    }
    int save(int id,String name,String email,String role,String department){
        update("INSERT IGNORE INTO departments VALUES(?)",department);
        if(id==0){
            one("INSERT INTO employees(name,email,job_title,department) VALUES(?,?,?,?)",name,email,role,department);
            return db.queryForObject("SELECT LAST_INSERT_ID()",Integer.class);
        }
        one("UPDATE employees SET name=?,email=?,job_title=?,department=? WHERE id=?",name,email,role,department,id);
        return id;
    }
    void audit(String actor,String event){one("INSERT INTO activity(actor,event) VALUES(?,?)",actor,event);}
}
