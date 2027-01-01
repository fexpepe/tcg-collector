package app.sleevu;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.CreateCredentialResponse;
import androidx.credentials.CreateRestoreCredentialRequest;
import androidx.credentials.CreateRestoreCredentialResponse;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.GetRestoreCredentialOption;
import androidx.credentials.RestoreCredential;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.CreateCredentialException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import androidx.credentials.exceptions.restorecredential.E2eeUnavailableException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Collections;

// A conta que vai junto para o celular novo (Restore Credentials, exigida pela Google
// Play a partir de abril de 2027). O Google Play Services guarda uma chave deste app e a
// leva na cópia do aparelho, sem abrir tela nenhuma. Quem conversa com o Supabase é a
// página (src/app-casca.js): aqui só entra e sai o JSON do WebAuthn. Os três métodos
// seguram qualquer erro: no Capacitor, exceção solta num plugin derruba o app.
@CapacitorPlugin(name = "Restaura")
public class Restaura extends Plugin {

    // Uma chave por app: criar de novo troca a que havia. { pedido } → { resposta, nuvem }
    @PluginMethod
    public void cria(PluginCall call) {
        cria(call, true);
    }

    private void cria(PluginCall call, boolean nuvem) {
        try {
            chaves().createCredentialAsync(getContext(), new CreateRestoreCredentialRequest(call.getString("pedido", ""), nuvem), null, ContextCompat.getMainExecutor(getContext()),
                new CredentialManagerCallback<CreateCredentialResponse, CreateCredentialException>() {
                    @Override
                    public void onResult(CreateCredentialResponse r) {
                        JSObject s = new JSObject();
                        s.put("resposta", ((CreateRestoreCredentialResponse) r).getResponseJson());
                        s.put("nuvem", nuvem);
                        call.resolve(s);
                    }

                    @Override
                    public void onError(@NonNull CreateCredentialException e) {
                        // Sem bloqueio de tela ou com a cópia do Google desligada, a chave não
                        // vai para a nuvem: fica só para a transferência entre os aparelhos.
                        if (nuvem && e instanceof E2eeUnavailableException) cria(call, false);
                        else call.reject(e.getType(), e);
                    }
                });
        } catch (Exception e) {
            call.reject("não deu", e);
        }
    }

    // { pedido } → { resposta }, ou {} quando o aparelho não tem chave.
    @PluginMethod
    public void le(PluginCall call) {
        try {
            GetCredentialRequest pedido = new GetCredentialRequest(Collections.singletonList(new GetRestoreCredentialOption(call.getString("pedido", ""))));
            chaves().getCredentialAsync(getContext(), pedido, null, ContextCompat.getMainExecutor(getContext()),
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse r) {
                        JSObject s = new JSObject();
                        Credential c = r.getCredential();
                        if (c instanceof RestoreCredential) s.put("resposta", ((RestoreCredential) c).getAuthenticationResponseJson());
                        call.resolve(s);
                    }

                    @Override
                    public void onError(@NonNull GetCredentialException e) {
                        if (e instanceof NoCredentialException) call.resolve(new JSObject());
                        else call.reject(e.getType(), e);
                    }
                });
        } catch (Exception e) {
            call.reject("não deu", e);
        }
    }

    @PluginMethod
    public void apaga(PluginCall call) {
        try {
            chaves().clearCredentialStateAsync(new ClearCredentialStateRequest(ClearCredentialStateRequest.TYPE_CLEAR_RESTORE_CREDENTIAL), null, ContextCompat.getMainExecutor(getContext()),
                new CredentialManagerCallback<Void, ClearCredentialException>() {
                    @Override
                    public void onResult(Void nada) {
                        call.resolve();
                    }

                    @Override
                    public void onError(@NonNull ClearCredentialException e) {
                        call.reject(e.getType(), e);
                    }
                });
        } catch (Exception e) {
            call.reject("não deu", e);
        }
    }

    private CredentialManager chaves() {
        return CredentialManager.create(getContext());
    }
}
