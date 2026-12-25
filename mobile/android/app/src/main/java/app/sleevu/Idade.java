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
    private static JSObject caso;

    // LABORATÓRIO: { lei, status, min, max, erro } passa a valer nas próximas perguntas.
    @PluginMethod
    public void finge(PluginCall call) {
        caso = call.getData().length() == 0 ? null : call.getData();
        call.resolve();
    }

    private static AgeSignalsManager falsa(JSObject c) {
        com.google.android.play.agesignals.testing.FakeAgeSignalsManager f = new com.google.android.play.agesignals.testing.FakeAgeSignalsManager();
        java.util.Set<Integer> leis = c.optBoolean("lei") ? java.util.Collections.singleton(ApplicableAgeFeature.MANDATORY_SHARING) : java.util.Collections.emptySet();
        f.setNextApplicableAgeFeaturesResult(com.google.android.play.agesignals.ApplicableAgeFeaturesResult.builder().setFeatures(leis).build());
        f.setNextAgeSignalsAccessResult(com.google.android.play.agesignals.AgeSignalsAccessResult.builder().setAgeSignalsStatus(c.optInt("status")).build());
        com.google.android.play.agesignals.AgeSignalsResult.Builder b = com.google.android.play.agesignals.AgeSignalsResult.builder();
        if (c.has("min")) b.setAgeLower(c.optInt("min"));
        if (c.has("max")) b.setAgeUpper(c.optInt("max"));
        f.setNextAgeSignalsResult(b.build());
        return f;
    }

    // O erro que a loja de verdade deu, pra o relatório.
    @PluginMethod
    public void erro(PluginCall call) {
        AgeSignalsManagerFactory.create(getContext()).getApplicableAgeFeatures(ApplicableAgeFeaturesRequest.builder().build())
            .addOnCompleteListener(t -> { JSObject o = new JSObject(); o.put("ok", t.isSuccessful()); o.put("erro", String.valueOf(t.getException())); if (t.isSuccessful()) o.put("leis", String.valueOf(t.getResult().features())); o.put("compartilhada", AgeSignalsStatus.SHARED); o.put("negada", AgeSignalsStatus.NOT_SHARED); o.put("verificar", AgeSignalsStatus.VERIFICATION_REQUIRED); call.resolve(o); });
    }

    @PluginMethod
    public void faixa(PluginCall call) {
        AgeSignalsManager loja = caso != null ? falsa(caso) : AgeSignalsManagerFactory.create(getContext());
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
