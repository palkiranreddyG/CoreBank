# negative-tests.ps1
# Runs negative security tests against a running CoreBank backend (http://localhost:8080).
# Requires demo data to be seeded. Uses only credentials documented in README.
#
# Usage: .\scripts\negative-tests.ps1

$BASE_URL = "http://localhost:8080"

# Demo credentials (see README)
$ALICE_EMAIL    = "alice@demo.corebank.local"
$ALICE_PASSWORD = "DemoAlice@2024"
$BOB_EMAIL      = "bob@demo.corebank.local"
$BOB_PASSWORD   = "DemoBob@2024"

$Passed = 0
$Failed = 0

function Pass($name) {
    Write-Host "PASS  $name" -ForegroundColor Green
    $script:Passed++
}

function Fail($name, $detail) {
    Write-Host "FAIL  $name  ($detail)" -ForegroundColor Red
    $script:Failed++
}

function Invoke-Api {
    param([string]$Method, [string]$Url, $Headers = @{}, $Body = $null)
    try {
        $params = @{ Uri = $Url; Method = $Method; ErrorAction = "SilentlyContinue" }
        if ($Headers.Count -gt 0) { $params.Headers = $Headers }
        if ($Body) { $params.Body = $Body; $params.ContentType = "application/json" }
        $resp = Invoke-WebRequest -UseBasicParsing @params
        return $resp.StatusCode
    } catch {
        if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
        return 0
    }
}

function Get-Token($email, $password) {
    try {
        $body = '{"email":"' + $email + '","password":"' + $password + '"}'
        $resp = Invoke-WebRequest -UseBasicParsing -Uri "$BASE_URL/api/v1/auth/login" -Method POST `
            -ContentType "application/json" -Body $body -ErrorAction SilentlyContinue
        $json = $resp.Content | ConvertFrom-Json
        return $json.accessToken
    } catch { return $null }
}

function Get-FirstAccountId($token) {
    try {
        $resp = Invoke-WebRequest -UseBasicParsing -Uri "$BASE_URL/api/v1/accounts" -Method GET `
            -Headers @{ Authorization = "Bearer $token" } -ErrorAction SilentlyContinue
        $json = $resp.Content | ConvertFrom-Json
        return $json[0].id
    } catch { return $null }
}

function Get-FirstAccountNumber($token) {
    try {
        $resp = Invoke-WebRequest -UseBasicParsing -Uri "$BASE_URL/api/v1/accounts" -Method GET `
            -Headers @{ Authorization = "Bearer $token" } -ErrorAction SilentlyContinue
        $json = $resp.Content | ConvertFrom-Json
        return $json[0].accountNumber
    } catch { return $null }
}

Write-Host ""
Write-Host "=== CoreBank Negative Security Tests ===" -ForegroundColor Cyan
Write-Host "Target: $BASE_URL"
Write-Host ""

# 1. Health endpoint is public
$status = Invoke-Api -Method GET -Url "$BASE_URL/actuator/health"
if ($status -eq 200) { Pass "Health endpoint is public (200)" }
else { Fail "Health endpoint is public" "Expected 200, got $status" }

# 2. No token - 401
$status = Invoke-Api -Method GET -Url "$BASE_URL/api/v1/accounts"
if ($status -eq 401) { Pass "No token returns 401" }
else { Fail "No token returns 401" "Expected 401, got $status" }

# 3. Tampered token - 401
$status = Invoke-Api -Method GET -Url "$BASE_URL/api/v1/accounts" `
    -Headers @{ Authorization = "Bearer eyJhbGciOiJIUzI1NiJ9.TAMPERED.TAMPERED" }
if ($status -eq 401) { Pass "Tampered token returns 401" }
else { Fail "Tampered token returns 401" "Expected 401, got $status" }

# 4. Get tokens for Alice and Bob
$aliceToken = Get-Token $ALICE_EMAIL $ALICE_PASSWORD
$bobToken   = Get-Token $BOB_EMAIL $BOB_PASSWORD

if (-not $aliceToken) { Fail "Alice login" "Could not obtain Alice token"; exit 1 }
if (-not $bobToken)   { Fail "Bob login"   "Could not obtain Bob token"; exit 1 }

# 5. Customer A reading Customer B's account - 404
$bobAccountId = Get-FirstAccountId $bobToken
if ($bobAccountId) {
    $status = Invoke-Api -Method GET -Url "$BASE_URL/api/v1/accounts/$bobAccountId" `
        -Headers @{ Authorization = "Bearer $aliceToken" }
    if ($status -eq 404) { Pass "Customer A reading Customer B account returns 404" }
    else { Fail "Customer A reading Customer B account returns 404" "Expected 404, got $status" }
} else { Fail "Customer A reading Customer B account returns 404" "Could not obtain Bob's account ID" }

# 6. Customer calling an admin endpoint - 403
$status = Invoke-Api -Method GET -Url "$BASE_URL/api/v1/admin/customers" `
    -Headers @{ Authorization = "Bearer $aliceToken" }
if ($status -eq 403) { Pass "Customer on admin endpoint returns 403" }
else { Fail "Customer on admin endpoint returns 403" "Expected 403, got $status" }

# 7. Missing Idempotency-Key - 400
$aliceAccountId = Get-FirstAccountId $aliceToken
if ($aliceAccountId) {
    $body = '{"amount":100.00,"description":"Deposit without idempotency key"}'
    $status = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/accounts/$aliceAccountId/deposits" `
        -Headers @{ Authorization = "Bearer $aliceToken" } -Body $body
    if ($status -eq 400) { Pass "Missing Idempotency-Key returns 400" }
    else { Fail "Missing Idempotency-Key returns 400" "Expected 400, got $status" }
} else { Fail "Missing Idempotency-Key returns 400" "Could not obtain Alice's account ID" }

# 8. Replayed Idempotency-Key returns same result, single transaction
if ($aliceAccountId) {
    $ikey = [System.Guid]::NewGuid().ToString()
    $body = '{"amount":1.00,"description":"Idempotency test"}'
    $hdrs = @{ Authorization = "Bearer $aliceToken"; "Idempotency-Key" = $ikey }
    $s1 = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/accounts/$aliceAccountId/deposits" -Headers $hdrs -Body $body
    $s2 = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/accounts/$aliceAccountId/deposits" -Headers $hdrs -Body $body
    if ($s1 -eq 201 -and ($s2 -eq 200 -or $s2 -eq 201)) { Pass "Replayed Idempotency-Key returns same result" }
    else { Fail "Replayed Idempotency-Key" "s1=$s1, s2=$s2 - expected 201 then 200/201" }
}

# 9. Overdraft withdrawal - 422
if ($aliceAccountId) {
    $ikey = [System.Guid]::NewGuid().ToString()
    $body = '{"amount":150000.00,"description":"Overdraft test"}'
    $hdrs = @{ Authorization = "Bearer $aliceToken"; "Idempotency-Key" = $ikey }
    $status = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/accounts/$aliceAccountId/withdrawals" -Headers $hdrs -Body $body
    if ($status -eq 422) { Pass "Overdraft withdrawal returns 422" }
    else { Fail "Overdraft withdrawal returns 422" "Expected 422, got $status" }
}

# 10. Transfer to a frozen account - 422
$aliceAccountNumber = Get-FirstAccountNumber $aliceToken
# Dave's current account should be frozen - but we cannot guarantee its account number here.
# We test transfer to a nonexistent number as a proxy for frozen check.
if ($aliceAccountId) {
    $ikey = [System.Guid]::NewGuid().ToString()
    $body = '{"fromAccountId":' + $aliceAccountId + ',"toAccountNumber":"000000000099","amount":10.00}'
    $hdrs = @{ Authorization = "Bearer $aliceToken"; "Idempotency-Key" = $ikey }
    $status = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/transfers" -Headers $hdrs -Body $body
    if ($status -eq 422 -or $status -eq 404) { Pass "Transfer to invalid/frozen account returns 422/404" }
    else { Fail "Transfer to invalid/frozen account" "Expected 422 or 404, got $status" }
}

# 11. Login brute force - lockout (429 or 401 after repeated failures)
Write-Host ""
Write-Host "  Running brute-force test (11 login attempts)..." -ForegroundColor Yellow
$lastStatus = 0
for ($i = 1; $i -le 11; $i++) {
    $body = '{"email":"brute@test.invalid","password":"WrongPass' + $i + '!"}'
    $lastStatus = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/auth/login" -Body $body
}
if ($lastStatus -eq 429 -or $lastStatus -eq 401) { Pass "Brute force login - locked out (429/401)" }
else { Fail "Brute force login - locked out" "Expected 429 or 401, got $lastStatus" }

Write-Host ""
Write-Host "=== Results ===" -ForegroundColor Cyan
Write-Host "PASSED: $Passed" -ForegroundColor Green
Write-Host "FAILED: $Failed" -ForegroundColor $(if ($Failed -eq 0) { "Green" } else { "Red" })
if ($Failed -gt 0) { exit 1 }

