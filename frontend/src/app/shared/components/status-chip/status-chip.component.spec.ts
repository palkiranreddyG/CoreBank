import { TestBed, ComponentFixture } from '@angular/core/testing';
import { StatusChipComponent } from './status-chip.component';

describe('StatusChipComponent', () => {
  let fixture: ComponentFixture<StatusChipComponent>;

  function createComponent(status: string) {
    fixture = TestBed.createComponent(StatusChipComponent);
    fixture.componentRef.setInput('status', status);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StatusChipComponent],
    }).compileComponents();
  });

  it('should render ACTIVE status', () => {
    const el = createComponent('ACTIVE');
    expect(el.querySelector('.status--active')).toBeTruthy();
    expect(el.textContent).toContain('Active');
  });

  it('should render FROZEN status', () => {
    const el = createComponent('FROZEN');
    expect(el.querySelector('.status--frozen')).toBeTruthy();
    expect(el.textContent).toContain('Frozen');
  });

  it('should render CLOSED status', () => {
    const el = createComponent('CLOSED');
    expect(el.querySelector('.status--closed')).toBeTruthy();
    expect(el.textContent).toContain('Closed');
  });

  it('should render PENDING status', () => {
    const el = createComponent('PENDING');
    expect(el.querySelector('.status--pending')).toBeTruthy();
    expect(el.textContent).toContain('Pending');
  });

  it('should handle lowercase input', () => {
    const el = createComponent('active');
    expect(el.querySelector('.status--active')).toBeTruthy();
  });

  it('should have accessible aria-label', () => {
    const el = createComponent('ACTIVE');
    const chip = el.querySelector('[role="status"]');
    expect(chip?.getAttribute('aria-label')).toContain('Active');
  });
});

