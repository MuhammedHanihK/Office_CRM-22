# OfficeCRM 22

**An AI-assisted Customer Relationship Management (CRM) system** designed to bring customer records, enquiries, applications, payments, tasks, documents, and staff activities together in one centralized workspace.

OfficeCRM helps teams manage day-to-day customer interactions while reducing duplicate records through optional customer suggestions and matching. Users can select an existing customer or manually enter details when creating customer-related records.

## Key Features

- **Customer management** – maintain customer profiles and related information in one place.
- **Smart customer suggestions** – suggest existing customers while entering names or mobile numbers, helping users find and link the correct record.
- **Optional customer linking** – choose an existing customer or enter details manually; linking is not forced.
- **Enquiry management** – record customer enquiries and connect them to an existing customer when a match is available.
- **Application records** – maintain customer application details and associate them with customer records.
- **Quick Entry** – quickly record payment/amount information or application details without navigating through the full workflow.
- **Task management** – organize customer-related tasks and track their progress.
- **SOP management** – maintain service/application procedure information and related requirements.
- **Document management** – upload and manage supported customer documents.
- **Visit and activity records** – keep track of customer visits and relevant activity history.
- **Role-based access** – support different access levels for super administrators, administrators, and staff.
- **Audit records** – retain activity information for accountability and tracking.

## Technology Stack

The application uses a web-based architecture with the following technologies:

- **Frontend:** React and Vite
- **Backend:** Node.js and Express
- **Database:** MongoDB with Mongoose
- **Authentication:** JSON Web Tokens (JWT)
- **Password hashing:** bcryptjs
- **File uploads:** Multer
- **Other backend utilities:** dotenv, CORS, and related Node.js packages

## Requirements

Install the following before running the project:

- Node.js and npm
- MongoDB Community Server or an accessible MongoDB instance
- Git (optional, for cloning the repository)

## Installation

1. Clone the repository:

   ```bash
   git clone <REPOSITORY_URL>
   ```

2. Open the project directory:

   ```bash
   cd OfficeCRM
   ```

3. Install dependencies:

   ```bash
   npm install
   ```

4. Create or configure the environment file as described below.

5. Build the frontend:

   ```bash
   npm run build
   ```

6. Start the application:

   ```bash
   npm start
   ```

Use the scripts defined in the repository's `package.json` if they differ from these commands.

## Environment Configuration

Create a `.env` file in the location expected by the backend. Keep this file private and do not commit credentials or secrets to GitHub.

Typical configuration values include:

```env
PORT=4003
CLIENT_ORIGIN=http://localhost:5173
MONGODB_URI=mongodb://127.0.0.1:27017/officecrm
JWT_SECRET=replace_with_a_long_random_secret_of_at_least_32_characters
```

- `PORT` – backend server port. The application has used `4003` as its default.
- `CLIENT_ORIGIN` – allowed frontend origin for cross-origin requests.
- `MONGODB_URI` – MongoDB connection string. Change this to match your database configuration.
- `JWT_SECRET` – a strong, private secret used to sign authentication tokens.

The exact variables required may depend on the enabled integrations and the current backend configuration. Keep any existing working `.env` values when updating an installation.

## Running on a Local Network

To let other computers on the same network access OfficeCRM:

1. Run MongoDB on the computer hosting the database.
2. Start OfficeCRM on the host computer.
3. Configure the backend and firewall to permit access from trusted local devices.
4. Open the application from another device using the host computer's LAN IP and configured port, for example:

   ```text
   http://<HOST-PC-IP>:4003
   ```

Keep the database and backend restricted to trusted networks. Do not expose MongoDB directly to the public internet.

## Updating an Existing Installation

Before updating, make a backup of the database and preserve the existing configuration and uploaded files. In particular, do not overwrite or delete the existing `.env` file, upload directories, or customer document storage.

A typical update sequence is:

```bash
npm install
npm run build
npm start
```

Stop the currently running application before replacing its application files. Confirm that the database connection and stored uploads remain available after the update.

## Security Notes

- Never commit `.env`, database credentials, JWT secrets, passwords, or private customer documents.
- Use a strong `JWT_SECRET` and protect access to the host computer.
- Restrict access to the application and database to authorized users and trusted networks.
- Back up the MongoDB database and uploaded customer files regularly.
- Treat customer application credentials and personal information as confidential.

## Project Status

OfficeCRM 22 includes customer suggestion and optional customer-linking improvements across customer-related workflows. The application is intended to support practical office operations; verify the current repository configuration and test your own database, integrations, and deployment environment before using it in production.

## License

No license has been specified. Unless a license is added to this repository, the default copyright rules apply and reuse or redistribution is not automatically permitted.
