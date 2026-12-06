
function orbitSecurePasswordDialog(message) {
  return new Promise(resolve => {
    const d=document.createElement('dialog');
    const f=document.createElement('form');
    const label=document.createElement('label');
    const input=document.createElement('input');
    const ok=document.createElement('button');
    const cancel=document.createElement('button');

    label.textContent=message;
    input.type='password';
    input.autocomplete='current-password';
    input.required=true;

    ok.type='submit';
    ok.textContent='تأكيد';
    cancel.type='button';
    cancel.textContent='إلغاء';

    f.append(label,input,ok,cancel);
    d.append(f);
    document.body.append(d);

    function finish(value){
      input.value='';
      d.remove();
      resolve(value);
    }

    f.addEventListener('submit',e=>{
      e.preventDefault();
      finish(input.value);
    });

    cancel.addEventListener('click',()=>finish(null));

    d.addEventListener('cancel',e=>{
      e.preventDefault();
      finish(null);
    });

    d.showModal();
    input.focus();
  });
}
