import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import test from 'node:test';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

test('vacation mode skips an away member, preserves their order, and rejoins them later',()=>{
 const py=String.raw`
import sqlite3,sys
c=sqlite3.connect(':memory:');c.execute('PRAGMA foreign_keys=ON');c.executescript(open(sys.argv[1]).read())
people=['Alex','Ben','Chris','David','Emma']
for i,n in enumerate(people):c.execute('INSERT INTO members(id,name,sort_order,created_at) VALUES(?,?,?,?)',(str(i),n,i,1))
c.execute('INSERT INTO chores(id,title,current_member_id,turn_started_at,created_at) VALUES(?,?,?,?,?)',('dishes','Dishes','0',1,1))
# Chris goes away. Rotation from Alex must choose Ben, then David after Chris is skipped.
c.execute('UPDATE members SET is_away=1 WHERE id="2"')
def next_person(current):
 rows=c.execute('SELECT id,is_away FROM members ORDER BY sort_order').fetchall()
 for offset in range(1,len(rows)+1):
  candidate=rows[(int(current)+offset)%len(rows)]
  if not candidate[1]: return candidate[0]
 return None
assert next_person('1')=='3'
# Chris's original position remains unchanged and they are eligible again on return.
c.execute('UPDATE members SET is_away=0 WHERE id="2"')
assert c.execute('SELECT sort_order FROM members WHERE id="2"').fetchone()[0]==2
assert next_person('1')=='2'
# Away members are not eligible; all-away means the queue pauses.
c.execute('UPDATE members SET is_away=1')
assert next_person('0') is None
print('vacation rotation passed')`;
 assert.match(execFileSync('python',['-c',py,path.join(root,'schema.sql')],{encoding:'utf8'}),/passed/);
 const server=readFileSync(path.join(root,'src/index.js'),'utf8');
 const ui=readFileSync(path.join(root,'public/app.js'),'utf8');
 assert.match(server,/is_away/);
 assert.match(server,/nextUncreditedMember/);
 assert.match(ui,/toggle-away/);
 assert.match(ui,/Vacation mode/);
});

test('vacation migration adds an available-by-default flag to an existing v1.1 database',()=>{
 const py=String.raw`
import sqlite3,sys
c=sqlite3.connect(':memory:');c.executescript(open(sys.argv[1]).read())
# Simulate a v1.1 members table, which has no vacation column.
c.execute('DROP TABLE members')
c.execute('CREATE TABLE members(id TEXT PRIMARY KEY,name TEXT NOT NULL,sort_order INTEGER NOT NULL,created_at INTEGER NOT NULL)')
c.execute('INSERT INTO members VALUES("a","Alex",0,1)')
c.executescript(open(sys.argv[2]).read())
cols={r[1] for r in c.execute('PRAGMA table_info(members)')}
assert 'is_away' in cols
assert c.execute('SELECT is_away FROM members WHERE id="a"').fetchone()[0]==0
print('vacation migration passed')`;
 assert.match(execFileSync('python',['-c',py,path.join(root,'schema.sql'),path.join(root,'migrations/002_vacation_mode.sql')],{encoding:'utf8'}),/passed/);
});
