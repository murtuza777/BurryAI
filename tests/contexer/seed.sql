-- Local test data only: the one test user, two loans, no other rows.
DELETE FROM loans;
DELETE FROM expenses;
INSERT INTO loans (id,user_id,loan_name,principal_amount,interest_rate,minimum_payment,remaining_balance,due_date)
SELECT '00000000-0000-4000-8000-000000000001',id,'Car loan',8000,4.5,150,8000,'2027-01-15' FROM users LIMIT 1;
INSERT INTO loans (id,user_id,loan_name,principal_amount,interest_rate,minimum_payment,remaining_balance,due_date)
SELECT '00000000-0000-4000-8000-000000000002',id,'Student loan',20000,6,0,20000,'2027-01-15' FROM users LIMIT 1;
INSERT INTO user_profiles (user_id,full_name,onboarding_completed) SELECT id,'Contexer Test',1 FROM users LIMIT 1
ON CONFLICT(user_id) DO UPDATE SET onboarding_completed=1;
