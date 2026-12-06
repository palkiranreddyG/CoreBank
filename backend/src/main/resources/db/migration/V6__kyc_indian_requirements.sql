-- V6__kyc_indian_requirements.sql
-- Forward-only migration for Indian KYC requirements, customer onboarding acknowledgement,
-- and extended KYC submission details. Runs as corebank_owner.

-- 1. Track whether a KYC-approved customer has acknowledged the post-approval onboarding modal
ALTER TABLE customers
    ADD COLUMN IF NOT EXISTS onboarding_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS father_or_spouse_name   VARCHAR(120),
    ADD COLUMN IF NOT EXISTS nationality             VARCHAR(60) DEFAULT 'Indian',
    ADD COLUMN IF NOT EXISTS city                    VARCHAR(100),
    ADD COLUMN IF NOT EXISTS state                   VARCHAR(100),
    ADD COLUMN IF NOT EXISTS postal_code             VARCHAR(10);

-- 2. Expand accepted Indian OVD types in kyc_submissions and add Indian KYC details
ALTER TABLE kyc_submissions DROP CONSTRAINT IF EXISTS kyc_submissions_document_type_check;
ALTER TABLE kyc_submissions ADD CONSTRAINT kyc_submissions_document_type_check
    CHECK (document_type IN (
        'AADHAAR',
        'PAN',
        'PASSPORT',
        'DRIVING_LICENCE',
        'VOTER_ID',
        'NPR_LETTER',
        'NREGA_JOB_CARD'
    ));

ALTER TABLE kyc_submissions
    ADD COLUMN IF NOT EXISTS has_pan               BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS form60_declared       BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS pan_masked            VARCHAR(20),
    ADD COLUMN IF NOT EXISTS pan_hash              CHAR(64),
    ADD COLUMN IF NOT EXISTS ovd_type              VARCHAR(30),
    ADD COLUMN IF NOT EXISTS ovd_number_masked     VARCHAR(40),
    ADD COLUMN IF NOT EXISTS ovd_number_hash       CHAR(64),
    ADD COLUMN IF NOT EXISTS father_or_spouse_name VARCHAR(120),
    ADD COLUMN IF NOT EXISTS nationality           VARCHAR(60),
    ADD COLUMN IF NOT EXISTS address_line          VARCHAR(300),
    ADD COLUMN IF NOT EXISTS city                  VARCHAR(100),
    ADD COLUMN IF NOT EXISTS state                 VARCHAR(100),
    ADD COLUMN IF NOT EXISTS postal_code           VARCHAR(10),
    ADD COLUMN IF NOT EXISTS occupation            VARCHAR(100),
    ADD COLUMN IF NOT EXISTS income_band           VARCHAR(50);
