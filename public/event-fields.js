export const eventFieldNames = ['eventDate', 'venue', 'startsAt', 'agenda', 'preparation', 'accessibility'];

export const eventFields = `<div class="two"><label class="field">Event date<input name="eventDate" type="date"></label>
  <label class="field">Start time at the venue<input name="startsAt" type="time"></label></div>
  <label class="field">Venue or public meeting point<input name="venue" maxlength="140" placeholder="Community centre, main entrance"></label>
  <label class="field">Schedule and activities<textarea name="agenda" maxlength="1500" placeholder="What will volunteers do and in what order?"></textarea></label>
  <label class="field">What to bring, costs or requirements<textarea name="preparation" maxlength="800" placeholder="Mention supplies, fees, training or who can take part."></textarea></label>
  <label class="field">Accessibility and travel<textarea name="accessibility" maxlength="800" placeholder="Mention step-free access, transport or an accessible meeting option."></textarea></label>`;
