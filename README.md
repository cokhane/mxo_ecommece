# Docker Compose Command Reference

###### FULL RESET (DELETES ALL DATA!)

docker-compose -f docker-compose.yml down -v
docker-compose -f docker-compose.yml build --no-cache
docker-compose -f docker-compose.yml up -d

**When to use:**

- Changed Dockerfile
- Changed package.json/yarn.lock
- Want fresh database (⚠️ DELETES DATA!)
- Fixing weird errors

###### REBUILD (KEEPS DATA)

docker-compose -f docker-compose.yml down -v
docker-compose -f docker-compose.yml build --no-cache
docker-compose -f docker-compose.yml up -d
docker-compose -f docker-compose.yml logs -f local_medusa

- Changed Dockerfile
- Changed dependencies
- Keep database data

###### NORMAL START
docker-compose -f docker-compose.yml up -d
docker-compose -f docker-compose.yml logs -f local_medusa

**When to use:**
- Starting work for the day
- After computer reboot
- Containers were stopped

###### QUICK RESTART (CODE CHANGES)

docker-compose -f docker-compose.yml restart local_medusa
docker-compose -f docker-compose.yml logs -f local_medusa

**When to use:**

- Changed JavaScript/TypeScript code only
- Quick restart needed

###### Drop all tables and re-migrate

yarn medusa db:rollback --all
yarn medusa db:migrate
yarn seed


##### Correct order 

run fe first 
and make a payload key 
fe should be running

npx medusa db:migrate
npx medusa exec ./src/scripts/seed.ts# mxo_ecommece
