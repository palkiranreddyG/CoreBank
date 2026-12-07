import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(HomeComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create HomeComponent and load /api/v1/ping successfully', async () => {
    expect(component).toBeTruthy();

    fixture.detectChanges(); // triggers ngOnInit -> checkHealth()

    const req = httpMock.expectOne('/api/v1/ping');
    expect(req.request.method).toBe('GET');

    // Simulate backend response with X-Correlation-Id header
    req.flush(
      { status: 'ok', service: 'corebank' },
      { headers: { 'X-Correlation-Id': 'test-uuid-correlation-123' } }
    );

    fixture.detectChanges();

    expect(component.pingData()).toEqual({ status: 'ok', service: 'corebank' });
    expect(component.correlationId()).toBe('test-uuid-correlation-123');
    expect(component.loading()).toBe(false);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('[data-testid="service-name"]')?.textContent?.trim()).toBe('corebank');
    expect(compiled.querySelector('[data-testid="status-badge"]')?.textContent?.trim()).toContain('ok');
    expect(compiled.querySelector('[data-testid="correlation-id"]')?.textContent?.trim()).toBe('test-uuid-correlation-123');
  });

  it('renders hero, feature cards, onboarding steps, security panel, and auth links', () => {
    fixture.detectChanges();
    const req = httpMock.expectOne('/api/v1/ping');
    req.flush({ status: 'ok', service: 'corebank' });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Bank Smarter.');
    expect(el.querySelectorAll('.feature-card').length).toBe(4);
    expect(el.querySelectorAll('.how-step').length).toBe(3);
    expect(el.querySelector('#security')?.textContent).toContain('Your Security');
    expect(el.querySelector('a[href="/register"]')).toBeTruthy();
    expect(el.querySelector('a[href="/login"]')).toBeTruthy();
    expect(el.querySelector('#about')?.textContent).toContain('Demonstration banking environment');
  });

  it('toggles and closes the mobile menu', () => {
    fixture.detectChanges();
    const req = httpMock.expectOne('/api/v1/ping');
    req.flush({ status: 'ok', service: 'corebank' });
    fixture.detectChanges();

    expect(component.mobileMenuOpen()).toBe(false);
    component.toggleMobileMenu();
    expect(component.mobileMenuOpen()).toBe(true);
    component.closeMobileMenu();
    expect(component.mobileMenuOpen()).toBe(false);
  });
});
