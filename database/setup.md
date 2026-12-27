# VoxBridge AI — MySQL 8 Database Setup

This project uses **MySQL 8** with the `utf8mb4` character set (`utf8mb4_unicode_ci`) so Indian, Arabic, East Asian, and European scripts store cleanly.

> **Security rule:** Never hardcode passwords or commit credentials to Git. Always supply database credentials through environment variables.

---

## Option A: Setup Using MySQL Workbench (Recommended for Beginners)

1. Open **MySQL Workbench 8.0** and connect to your local **MySQL80** instance (`localhost:3306`).
2. Go to **File → Open SQL Script...** and select `database/schema.sql`.
3. Click the **Execute** button (lightning bolt icon) to run the script.
4. Refresh the **Schemas** sidebar on the left and confirm `voxbridge_db` appears with two tables:
   - `users`
   - `translation_history`

---

## Option B: Setup Using Command Line (PowerShell)

Because `mysql` is not on your system `PATH`, use the full executable path:

```powershell
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p -e "source <path-to-repo>/database/schema.sql"
```

Enter your MySQL root password when prompted (it will not be stored anywhere).

---

## Optional (Recommended): Create a Dedicated Least-Privilege App User

In MySQL Workbench (or CLI), run the following after replacing `<STRONG_PASSWORD>` with your own password:

```sql
CREATE USER IF NOT EXISTS 'voxbridge_user'@'localhost' IDENTIFIED BY '<STRONG_PASSWORD>';
GRANT SELECT, INSERT, UPDATE, DELETE ON voxbridge_db.* TO 'voxbridge_user'@'localhost';
FLUSH PRIVILEGES;
```

---

## Verify the Schema

Run these queries in MySQL Workbench (or via CLI):

```sql
USE voxbridge_db;
SHOW TABLES;
DESCRIBE users;
DESCRIBE translation_history;
SHOW INDEX FROM translation_history;
SELECT DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME
FROM information_schema.SCHEMATA
WHERE SCHEMA_NAME = 'voxbridge_db';
```

Expected results:
- `DEFAULT_CHARACTER_SET_NAME` = `utf8mb4`, `DEFAULT_COLLATION_NAME` = `utf8mb4_unicode_ci`
- `users`: primary key `id`, unique constraint `uk_users_email` on `email`
- `translation_history`: primary key `id`, foreign key `fk_history_user` (`user_id` → `users.id`, `ON DELETE CASCADE`), check constraint `chk_translation_type` (`TEXT`, `VOICE`, `IMAGE`), indexes `idx_history_user_created` and `idx_history_user_type`

---

## Environment Variables Required for Spring Boot (Stage 4)

Before starting the Spring Boot backend in a PowerShell terminal, set these variables **in that terminal session only** (do not commit them):

```powershell
$env:DB_URL="jdbc:mysql://localhost:3306/voxbridge_db?useUnicode=true&characterEncoding=UTF-8&serverTimezone=UTC"
$env:DB_USERNAME="voxbridge_user"   # or your local MySQL username
$env:DB_PASSWORD="<your-mysql-password>"
$env:JWT_SECRET="<at-least-32-character-random-secret>"
```

You can generate a strong random `JWT_SECRET` in PowerShell with:

```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
```
