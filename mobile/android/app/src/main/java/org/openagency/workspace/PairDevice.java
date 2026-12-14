package org.openagency.workspace;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.util.Date;
import javax.security.auth.x500.X500Principal;

public final class PairDevice extends BroadcastReceiver {
    private static final String ALIAS = "open-agency-wifi-v1";

    static KeyStore.PrivateKeyEntry identity() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        return (KeyStore.PrivateKeyEntry) store.getEntry(ALIAS, null);
    }

    @Override public void onReceive(Context context, Intent intent) {
        try {
            if (identity() == null) {
                // A signed self-issued leaf is pinned as the sole client by the laptop.
                KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA", "AndroidKeyStore");
                generator.initialize(new KeyGenParameterSpec.Builder(ALIAS,
                        KeyProperties.PURPOSE_SIGN | KeyProperties.PURPOSE_VERIFY)
                        .setKeySize(2048)
                        .setCertificateSubject(new X500Principal("CN=Open Agency Android"))
                        .setCertificateNotBefore(new Date(System.currentTimeMillis() - 86400000L))
                        .setCertificateNotAfter(new Date(System.currentTimeMillis() + 5L * 365 * 86400000L))
                        .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA384,
                                KeyProperties.DIGEST_SHA512)
                        .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1,
                                KeyProperties.SIGNATURE_PADDING_RSA_PSS)
                        .build());
                generator.generateKeyPair();
            }
            setResultData(Base64.encodeToString(identity().getCertificate().getEncoded(), Base64.NO_WRAP));
        } catch (Exception error) {
            setResultCode(1);
        }
    }
}
