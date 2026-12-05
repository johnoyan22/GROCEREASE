<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Verify your GrocerEase email</title></head>
<body style="margin:0;background:#f2f7f2;color:#172117;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f7f2">
    <tr><td align="center" style="padding:24px 12px">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background:#fff;border:1px solid #cedecc">
            <tr><td style="padding:16px 24px;background:#006e00;color:#fff;font-size:22px;font-weight:bold">GrocerEase</td></tr>
            <tr><td style="padding:24px;line-height:1.5">
                <h1 style="margin:0 0 12px;font-size:23px">Verify your email address</h1>
                <p>Confirm your email to start shopping with GrocerEase.</p>
                <p style="margin:24px 0"><a href="{{ $url }}" style="display:inline-block;padding:12px 18px;background:#006e00;color:#fff;border-radius:6px;text-decoration:none;font-weight:bold">Verify email address</a></p>
                <p>This link expires in {{ $minutes }} minutes. Sign in with the Shopper account you registered when prompted.</p>
                <p style="font-size:13px;color:#4b5b4b">You can also <a href="{{ $url }}" style="color:#006e00">open the verification link</a> in your browser.</p>
            </td></tr>
        </table>
    </td></tr>
</table>
</body>
</html>
