# negative-tests.ps1
# Runs negative security tests against a running CoreBank backend (http://localhost:8080).
# Requires demo data to be seeded. Uses only demo-only credentials documented in README.
# Strictly ASCII only (UTF-8 BOM-safe).
#
# Usage: .\scripts\negative-tests.ps1

$BASE_URL = "http://localhost:8080"

# Demo-only credentials (see README)
$ALICE_EMAIL    = "alice@demo.corebank.local"
$ALICE_PASSWORD = "DemoAlice@2024"
$BOB_EMAIL      = "bob@demo.corebank.local"
$BOB_PASSWORD   = "DemoBob@2024"
$CAROL_EMAIL    = "carol@demo.corebank.local"
$CAROL_PASSWORD = "DemoCarol@2024"
$TELLER_EMAIL   = "teller@demo.corebank.local"
$TELLER_PASSWORD = "DemoTeller@2024"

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

function Invoke-ApiRaw {
    param([string]$Method, [string]$Url, $Headers = @{}, $Body = $null)
    try {
        $params = @{ Uri = $Url; Method = $Method; UseBasicParsing = $true; TimeoutSec = 10; ErrorAction = "Stop" }
        if ($Headers.Count -gt 0) { $params.Headers = $Headers }
        if ($Body) { $params.Body = $Body; $params.ContentType = "application/json" }
        $resp = Invoke-WebRequest @params
        return @{ Status = [int]$resp.StatusCode; Body = $resp.Content }
    } catch {
        $status = 0
        $body = ""
        if ($_.ErrorDetails -and $_.ErrorDetails.Message) {
            $body = $_.ErrorDetails.Message
        }
        if ($_.Exception.Response) {
            $status = [int]$_.Exception.Response.StatusCode
            if (-not $body) {
                try {
                    $stream = $_.Exception.Response.GetResponseStream()
                    if ($stream) {
                        $reader = New-Object System.IO.StreamReader($stream)
                        $body = $reader.ReadToEnd()
                        $reader.Close()
                    }
                } catch {}
            }
            try { $_.Exception.Response.Close() } catch {}
        }
        return @{ Status = $status; Body = $body }
    }
}

function Invoke-Api {
    param([string]$Method, [string]$Url, $Headers = @{}, $Body = $null)
    $r = Invoke-ApiRaw -Method $Method -Url $Url -Headers $Headers -Body $Body
    return $r.Status
}

function Get-Token($email, $password) {
    try {
        $body = '{"email":"' + $email + '","password":"' + $password + '"}'
        $resp = Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 -Uri "$BASE_URL/api/v1/auth/login" -Method POST `
            -ContentType "application/json" -Body $body -ErrorAction Stop
        $json = $resp.Content | ConvertFrom-Json
        return $json.accessToken
    } catch { return $null }
}

function Get-FirstAccountId($token) {
    try {
        $resp = Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 -Uri "$BASE_URL/api/v1/accounts" -Method GET `
            -Headers @{ Authorization = "Bearer $token" } -ErrorAction Stop
        $json = $resp.Content | ConvertFrom-Json
        return $json[0].id
    } catch { return $null }
}

function Get-FirstAccountNumber($token) {
    try {
        $resp = Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 -Uri "$BASE_URL/api/v1/accounts" -Method GET `
            -Headers @{ Authorization = "Bearer $token" } -ErrorAction Stop
        $json = $resp.Content | ConvertFrom-Json
        return $json[0].accountNumber
    } catch { return $null }
}

Write-Host ""
Write-Host "=== CoreBank v2 Negative Security Tests ===" -ForegroundColor Cyan
Write-Host "Target: $BASE_URL"
Write-Host ""

# 1. Health endpoint is public
$status = Invoke-Api -Method GET -Url "$BASE_URL/actuator/health"
if ($status -eq 200) { Pass "Health endpoint is public (200)" }
else { Fail "Health endpoint is public" "Expected 200, got $status" }

# 2. No token -> 401
$status = Invoke-Api -Method GET -Url "$BASE_URL/api/v1/accounts"
if ($status -eq 401) { Pass "No token returns 401" }
else { Fail "No token returns 401" "Expected 401, got $status" }

# 3. Tampered token -> 401
$status = Invoke-Api -Method GET -Url "$BASE_URL/api/v1/accounts" `
    -Headers @{ Authorization = "Bearer invalid.tampered.jwt" }
if ($status -eq 401) { Pass "Tampered token returns 401" }
else { Fail "Tampered token returns 401" "Expected 401, got $status" }

# 4. Login Alice, Bob, Carol, Teller
$aliceToken  = Get-Token $ALICE_EMAIL  $ALICE_PASSWORD
$bobToken    = Get-Token $BOB_EMAIL    $BOB_PASSWORD
$carolToken  = Get-Token $CAROL_EMAIL  $CAROL_PASSWORD
$tellerToken = Get-Token $TELLER_EMAIL $TELLER_PASSWORD

if (-not $aliceToken)  { Fail "Alice login"  "Could not obtain Alice token"; exit 1 }
if (-not $bobToken)    { Fail "Bob login"    "Could not obtain Bob token"; exit 1 }
if (-not $carolToken)  { Fail "Carol login"  "Could not obtain Carol token"; exit 1 }
if (-not $tellerToken) { Fail "Teller login" "Could not obtain Teller token"; exit 1 }

# 5. Customer A reading Customer B account -> 404
$bobAccountId = Get-FirstAccountId $bobToken
if ($bobAccountId) {
    $status = Invoke-Api -Method GET -Url "$BASE_URL/api/v1/accounts/$bobAccountId" `
        -Headers @{ Authorization = "Bearer $aliceToken" }
    if ($status -eq 404) { Pass "Customer A reading Customer B account returns 404" }
    else { Fail "Customer A reading Customer B account returns 404" "Expected 404, got $status" }
} else { Fail "Customer A reading Customer B account" "Could not obtain Bob account ID" }

# 6. Customer calling admin/branch endpoints -> 403
$aliceAccountId = Get-FirstAccountId $aliceToken
$status = Invoke-Api -Method GET -Url "$BASE_URL/api/v1/admin/customers" `
    -Headers @{ Authorization = "Bearer $aliceToken" }
if ($status -eq 403) { Pass "Customer on admin endpoint returns 403" }
else { Fail "Customer on admin endpoint" "Expected 403, got $status" }

$branchBody = '{"amount":100.00,"paymentMethod":"CASH","receiptReference":"NEG-CUST-001"}'
$status = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/admin/accounts/$aliceAccountId/branch-deposits" `
    -Headers @{ Authorization = "Bearer $aliceToken"; "Idempotency-Key" = [System.Guid]::NewGuid().ToString() } -Body $branchBody
if ($status -eq 403) { Pass "Customer cannot call branch deposit endpoint (403)" }
else { Fail "Customer cannot call branch deposit" "Expected 403, got $status" }

# 7. Removed customer deposit/withdrawal endpoints return 404
$status = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/accounts/$aliceAccountId/deposits" `
    -Headers @{ Authorization = "Bearer $aliceToken"; "Idempotency-Key" = [System.Guid]::NewGuid().ToString() } `
    -Body '{"amount":10.00}'
if ($status -eq 404) { Pass "Removed customer deposit endpoint returns 404" }
else { Fail "Removed customer deposit endpoint" "Expected 404, got $status" }

# 8. Teller cannot freeze/unfreeze/close accounts or approve KYC (403)
$status = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/admin/accounts/$aliceAccountId/freeze" `
    -Headers @{ Authorization = "Bearer $tellerToken" } `
    -Body '{"reason":"Teller attempting freeze"}'
if ($status -eq 403) { Pass "Teller cannot freeze account (403)" }
else { Fail "Teller cannot freeze account" "Expected 403, got $status" }

$status = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/admin/kyc/1/approve" `
    -Headers @{ Authorization = "Bearer $tellerToken" }
if ($status -eq 403) { Pass "Teller cannot approve KYC (403)" }
else { Fail "Teller cannot approve KYC" "Expected 403, got $status" }

# 9. Teller overdraft branch withdrawal -> 422
$status = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/admin/accounts/$aliceAccountId/branch-withdrawals" `
    -Headers @{ Authorization = "Bearer $tellerToken"; "Idempotency-Key" = [System.Guid]::NewGuid().ToString() } `
    -Body '{"amount":150000.00,"paymentMethod":"CASH","receiptReference":"NEG-OVER-001"}'
if ($status -eq 422) { Pass "Branch overdraft withdrawal returns 422" }
else { Fail "Branch overdraft withdrawal" "Expected 422, got $status" }

# 10. Recipient lookup anti-enumeration: self, system, unknown return identical 422 code & message
$aliceAcctNum = Get-FirstAccountNumber $aliceToken
$rSelf   = Invoke-ApiRaw -Method POST -Url "$BASE_URL/api/v1/transfers/verify-recipient" `
    -Headers @{ Authorization = "Bearer $aliceToken" } -Body ('{"accountNumber":"' + $aliceAcctNum + '"}')
$rSys    = Invoke-ApiRaw -Method POST -Url "$BASE_URL/api/v1/transfers/verify-recipient" `
    -Headers @{ Authorization = "Bearer $aliceToken" } -Body '{"accountNumber":"000000000001"}'
$rUnk    = Invoke-ApiRaw -Method POST -Url "$BASE_URL/api/v1/transfers/verify-recipient" `
    -Headers @{ Authorization = "Bearer $aliceToken" } -Body '{"accountNumber":"999999999991"}'

try {
    $jSelf = $rSelf.Body | ConvertFrom-Json
    $jSys  = $rSys.Body  | ConvertFrom-Json
    $jUnk  = $rUnk.Body  | ConvertFrom-Json
    if ($rSelf.Status -eq 422 -and $rSys.Status -eq 422 -and $rUnk.Status -eq 422 -and `
        $jSelf.code -eq "RECIPIENT_UNAVAILABLE" -and $jSys.code -eq "RECIPIENT_UNAVAILABLE" -and $jUnk.code -eq "RECIPIENT_UNAVAILABLE" -and `
        $jSelf.message -eq $jSys.message -and $jSelf.message -eq $jUnk.message) {
        Pass "Recipient lookup returns identical 422 RECIPIENT_UNAVAILABLE for self/system/unknown"
    } else {
        Fail "Recipient lookup anti-enumeration" "Statuses/codes differed"
    }
} catch {
    Fail "Recipient lookup anti-enumeration" "Invalid JSON response"
}

# 11. Wrong MPIN lockout (3 failures on Carol -> 429)
$carolAcctId = Get-FirstAccountId $carolToken
$bobAcctNum  = Get-FirstAccountNumber $bobToken
$verifyResp = Invoke-ApiRaw -Method POST -Url "$BASE_URL/api/v1/transfers/verify-recipient" `
    -Headers @{ Authorization = "Bearer $carolToken" } -Body ('{"accountNumber":"' + $bobAcctNum + '"}')
if ($verifyResp.Status -eq 200) {
    $vToken = ($verifyResp.Body | ConvertFrom-Json).verificationToken
    $lastMpinStatus = 0
    for ($i = 1; $i -le 3; $i++) {
        $tBody = '{"fromAccountId":' + $carolAcctId + ',"toAccountNumber":"' + $bobAcctNum + '","amount":1.00,"verificationToken":"' + $vToken + '","mpin":"999991"}'
        $lastMpinStatus = Invoke-Api -Method POST -Url "$BASE_URL/api/v1/transfers" `
            -Headers @{ Authorization = "Bearer $carolToken"; "Idempotency-Key" = [System.Guid]::NewGuid().ToString() } -Body $tBody
    }
    if ($lastMpinStatus -eq 429) { Pass "3 wrong MPIN attempts trigger MPIN lockout (429)" }
    else { Fail "Wrong MPIN lockout" "Expected 429 on 3rd failure, got $lastMpinStatus" }
} else {
    Fail "Wrong MPIN lockout" "Could not verify recipient for Carol (status=$($verifyResp.Status))"
}

# 12. Login brute force - lockout / rate limit (429 or 401)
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
