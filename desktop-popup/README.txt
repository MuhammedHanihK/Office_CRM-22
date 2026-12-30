Office CRM Quick Entry — Enhanced build
=======================================

Base: desktop-popup20.zip (same source as desktop-popupV3.zip)

Included improvements
--------------------
1. Automatic sign-out after 3 hours without interaction with the popup. The timer
   checks once per minute. The sign-in token and form contents are cleared on lock.
2. The last selected tab (Amount received / Application) is stored in the local
   config file and restored on the next launch.
3. No system-tray redesign was made, as requested. The existing tray controls remain.
4. A server connection indicator checks whether the configured host/port is reachable
   every 30 seconds. It uses a short TCP timeout and does not require a particular
   API health endpoint.
5. Duplicate warning: if the exact same payload is submitted again within 2 minutes
   after a confirmed save, the user must confirm the second submission.
6. The signed-in role is displayed and must be one of superadmin/admin/staff.
   Actual authorization remains enforced by the OfficeCRM API. HTTP 403 responses
   are shown as permission errors; the client does not invent role permissions.
7. Save errors keep the entered values. Requests are never automatically retried,
   because a timeout can happen after the server has already saved the record.
   The user is advised to check OfficeCRM before manually retrying an uncertain save.

Important integration notes
---------------------------
- Default server remains http://localhost:4003, matching the supplied V20/V3 build.
- This package only changes the desktop PowerShell popup. It cannot add or alter
  server-side role permissions, database-level idempotency, or transaction uniqueness.
  Those require the matching OfficeCRM backend source. The duplicate warning here is
  a client-side safeguard, not a guarantee against duplicates from another computer.
- Install with Install.bat. It creates Startup and Desktop shortcuts for the current
  Windows user. Run on Windows 10/11 with Windows PowerShell and WPF available.
