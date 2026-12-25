package app.sleevu;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.agesignals.AgeSignalsAccessRequest;
import com.google.android.play.agesignals.AgeSignalsManager;
import com.google.android.play.agesignals.AgeSignalsManagerFactory;
import com.google.android.play.agesignals.AgeSignalsRequest;
import com.google.android.play.agesignals.ApplicableAgeFeaturesRequest;
import com.google.android.play.agesignals.model.AgeSignalsStatus;
import com.google.android.play.agesignals.model.ApplicableAgeFeature;

// A faixa de idade que a Google Play informa sobre quem usa o celular (Play Age
// Signals), para o src/app-casca.js. Só segue onde a lei obriga a loja a informar:
// ali ela responde sem abrir nada. No resto do mundo a loja perguntaria à pessoa se
// quer compartilhar a idade, e o Sleevu não precisa disso.
@CapacitorPlugin(name = "Idade")
public class Idade extends Plugin {

    // { min, max } como a loja mandou (18 ou mais vem só com min), ou {} sem resposta.
    @PluginMethod
    public void faixa(PluginCall call) {
        AgeSignalsManager loja = AgeSignalsManagerFactory.create(getContext());
        loja.getApplicableAgeFeatures(ApplicableAgeFeaturesRequest.builder().build())
            .onSuccessTask(r -> {
                if (!r.features().contains(ApplicableAgeFeature.MANDATORY_SHARING)) throw new Exception("aqui a loja não é obrigada a informar");
                return loja.requestAgeSignalsAccess(AgeSignalsAccessRequest.builder().setActivity(getActivity()).build());
            })
            .onSuccessTask(r -> {
                if (!Integer.valueOf(AgeSignalsStatus.SHARED).equals(r.ageSignalsStatus())) throw new Exception("a loja não informou");
                return loja.checkAgeSignals(AgeSignalsRequest.builder().build());
            })
            .addOnCompleteListener(t -> {
                JSObject faixa = new JSObject();
                if (t.isSuccessful()) {
                    faixa.put("min", t.getResult().ageLower());
                    faixa.put("max", t.getResult().ageUpper());
                }
                call.resolve(faixa);
            });
    }
}
